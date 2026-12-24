import java.lang.instrument.Instrumentation;
import java.lang.reflect.Array;
import java.lang.reflect.Constructor;
import java.lang.reflect.Executable;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Consumer;

/** Reaches the parts of the running game, whatever its version calls them. */
final class Game {
  private static final ClassValue<Map<String, Method>> accessors = new ClassValue<Map<String, Method>>() {
    @Override protected Map<String, Method> computeValue(Class<?> type) {
      return new ConcurrentHashMap<>();
    }
  };
  private static volatile Instrumentation instrumentation;

  private Game() {}

  static void enter(Instrumentation running) {
    instrumentation = running;
  }

  /** Only one already loaded: loading a class of the game before the mods are in place breaks it. */
  static Class<?> findLoaded(String asked) {
    List<String> names = GameNames.typesOf(asked);
    for (Class<?> loaded : instrumentation.getAllLoadedClasses()) if (names.contains(loaded.getName())) return loaded;
    return null;
  }

  static Class<?> load(ClassLoader loader, String asked) throws ClassNotFoundException {
    Class<?> found = find(loader, asked);
    if (found == null) throw new ClassNotFoundException(asked);
    return found;
  }

  /** Null in a version without it. */
  static Class<?> find(ClassLoader loader, String asked) {
    for (String name : GameNames.typesOf(asked)) {
      try {
        return Class.forName(name, false, loader);
      } catch (ClassNotFoundException otherVersion) {
        // It may go by the next one.
      }
    }
    return null;
  }

  static void setField(Object target, String name, Object value) throws Exception {
    find(target.getClass(), name).set(target, value);
  }

  static Object field(Object target, String name) throws Exception {
    return find(target.getClass(), name).get(target);
  }

  static Field find(Class<?> type, String name) throws Exception {
    Field found = findField(type, name);
    if (found == null) throw new NoSuchFieldException(type.getName() + "." + name);
    return found;
  }

  private static Field findField(Class<?> type, String name) throws Exception {
    for (Class<?> owner = type; owner != null; owner = owner.getSuperclass()) {
      for (Field field : owner.getDeclaredFields()) {
        if (!GameNames.isField(owner, name, field.getName())) continue;
        open(owner);
        field.setAccessible(true);
        return field;
      }
    }
    return null;
  }

  static boolean hasField(Object target, String name) throws Exception {
    return findField(target.getClass(), name) != null;
  }

  static boolean hasMethod(Object target, String name) {
    return findMethod(typeOf(target), name) != null;
  }

  private static Class<?> typeOf(Object target) {
    return target instanceof Class ? (Class<?>) target : target.getClass();
  }

  /** The one of this name closest to the class. Overloads are told apart by `call`. */
  static Method findMethod(Class<?> type, String name) {
    for (Class<?> owner = type; owner != null; owner = owner.getSuperclass()) {
      for (Method method : owner.getDeclaredMethods()) if (GameNames.isMethod(type, name, method)) return method;
    }
    for (Method method : type.getMethods()) if (GameNames.isMethod(type, name, method)) return method;
    return null;
  }

  /** For what is asked too often to be looked up each time. */
  static Method method(Class<?> type, String name, Class<?>... takes) throws Exception {
    for (Class<?> owner = type; owner != null; owner = owner.getSuperclass()) {
      for (Method method : owner.getDeclaredMethods()) {
        if (!GameNames.isMethod(type, name, method) || !Arrays.equals(method.getParameterTypes(), takes)) continue;
        open(owner);
        method.setAccessible(true);
        return method;
      }
    }
    for (Method method : type.getMethods()) if (GameNames.isMethod(type, name, method) && Arrays.equals(method.getParameterTypes(), takes)) return method;
    throw new NoSuchMethodException(type.getName() + "." + name);
  }

  /** A static method when the target is a class. The arguments tell overloads apart. */
  static Object call(Object target, String name, Object... args) throws Exception {
    Class<?> type = typeOf(target);
    // Avoid enumerating the game's methods on every poll. Overloads with arguments still need resolution.
    Map<String, Method> cached = args.length == 0 ? accessors.get(type) : null;
    Method accessor = cached == null ? null : cached.get(name);
    if (accessor != null) return accessor.invoke(target instanceof Class ? null : target);
    for (Class<?> owner = type; owner != null; owner = owner.getSuperclass()) {
      for (Method method : owner.getDeclaredMethods()) {
        if (!GameNames.isMethod(type, name, method) || !accepts(method.getParameterTypes(), args)) continue;
        open(owner);
        method.setAccessible(true);
        if (cached != null) cached.put(name, method);
        return method.invoke(target instanceof Class ? null : target, args);
      }
    }
    // Inherited from an interface, as Multimap's putAll is.
    for (Method method : type.getMethods()) {
      if (!GameNames.isMethod(type, name, method) || !accepts(method.getParameterTypes(), args)) continue;
      open(method.getDeclaringClass());
      method.setAccessible(true);
      return method.invoke(target instanceof Class ? null : target, args);
    }
    throw new NoSuchMethodException(type.getName() + "." + name);
  }

  /** For a method that takes more in some versions than in others: these are what it is given, wherever each goes. */
  static Object callWith(Object target, String name, Object... known) throws Exception {
    List<Method> named = new ArrayList<>();
    for (Class<?> owner = typeOf(target); owner != null; owner = owner.getSuperclass()) {
      for (Method method : owner.getDeclaredMethods()) if (GameNames.isMethod(typeOf(target), name, method)) named.add(method);
    }
    Method method = takingMost(named, known);
    if (method == null) throw new NoSuchMethodException(typeOf(target).getName() + "." + name);
    open(method.getDeclaringClass());
    method.setAccessible(true);
    return method.invoke(Modifier.isStatic(method.getModifiers()) ? null : target, fill(method.getParameterTypes(), known));
  }

  static Object construct(ClassLoader loader, String asked, Object... known) throws Exception {
    Class<?> type = load(loader, asked);
    Constructor<?> maker = takingMost(Arrays.asList(type.getDeclaredConstructors()), known);
    if (maker == null) throw new NoSuchMethodException(asked);
    open(type);
    maker.setAccessible(true);
    return maker.newInstance(fill(maker.getParameterTypes(), known));
  }

  static boolean isMadeWith(Class<?> type, Class<?> taken) {
    for (Constructor<?> maker : type.getDeclaredConstructors()) if (Arrays.asList(maker.getParameterTypes()).contains(taken)) return true;
    return false;
  }

  /** Of the ones that take as much of what is known, the one that asks for the least else. */
  private static <T extends Executable> T takingMost(List<T> candidates, Object[] known) {
    T best = null;
    int most = -1, least = 0;
    for (T candidate : candidates) {
      Class<?>[] types = candidate.getParameterTypes();
      int used = 0;
      boolean[] isUsed = new boolean[known.length];
      for (Class<?> type : types) {
        int match = matchFor(type, known, isUsed);
        if (match < 0) continue;
        isUsed[match] = true;
        used++;
      }
      int missing = types.length - used;
      if (used < most || used == most && missing >= least) continue;
      best = candidate;
      most = used;
      least = missing;
    }
    return best;
  }

  private static int matchFor(Class<?> type, Object[] known, boolean[] isUsed) {
    for (int index = 0; index < known.length; index++) if (!isUsed[index] && known[index] != null && boxed(type).isInstance(known[index])) return index;
    return -1;
  }

  private static Object[] fill(Class<?>[] types, Object[] known) throws Exception {
    Object[] args = new Object[types.length];
    boolean[] isUsed = new boolean[known.length];
    for (int index = 0; index < types.length; index++) {
      int match = matchFor(types[index], known, isUsed);
      if (match >= 0) isUsed[match] = true;
      args[index] = match >= 0 ? known[match] : supply(types[index], known);
    }
    return args;
  }

  /** What stands for a value nobody has: made out of a known one, or the emptiest of its kind. */
  private static Object supply(Class<?> type, Object[] known) throws Exception {
    if (type == boolean.class) return false;
    if (type == int.class) return 0;
    if (type == long.class) return 0L;
    if (type == float.class) return 0f;
    if (type == Optional.class) return Optional.empty();
    if (type == Consumer.class) return (Consumer<Object>) (ignored) -> {};
    if (type == Runnable.class) return (Runnable) () -> {};
    if (type.isArray()) return Array.newInstance(type.getComponentType(), 0);
    if (type.isInterface() || type.isEnum() || type.getName().startsWith("java.")) return null;
    for (Method maker : type.getDeclaredMethods()) {
      if (!Modifier.isStatic(maker.getModifiers()) || maker.getReturnType() != type || maker.getParameterCount() != 1) continue;
      int match = matchFor(maker.getParameterTypes()[0], known, new boolean[known.length]);
      if (match < 0 || known[match] instanceof String) continue;
      open(type);
      maker.setAccessible(true);
      return maker.invoke(null, known[match]);
    }
    for (Constructor<?> maker : type.getConstructors()) {
      if (maker.getParameterCount() == 0 || !takesOnlyNumbers(maker)) continue;
      open(type);
      return maker.newInstance(fill(maker.getParameterTypes(), new Object[0]));
    }
    return null;
  }

  private static boolean takesOnlyNumbers(Constructor<?> maker) {
    for (Class<?> type : maker.getParameterTypes()) if (!type.isPrimitive()) return false;
    return true;
  }

  private static Class<?> boxed(Class<?> type) {
    return type == boolean.class ? Boolean.class : type == int.class ? Integer.class : type == long.class ? Long.class : type;
  }

  /** The names of these stay even in a game with every other one shortened. */
  static Object constant(Class<?> type, String name) {
    for (Object constant : type.getEnumConstants()) if (((Enum<?>) constant).name().equals(name)) return constant;
    return null;
  }

  static boolean accepts(Class<?>[] types, Object[] args) {
    if (types.length != args.length) return false;
    for (int index = 0; index < types.length; index++) {
      Class<?> type = types[index];
      if (args[index] == null ? type.isPrimitive() : !boxed(type).isInstance(args[index])) return false;
    }
    return true;
  }

  /** Java 9+: some loaders keep the game in a named module, which has to open the package to this agent. */
  static void open(Class<?> owner) throws Exception {
    Method getModule;
    try {
      getModule = Class.class.getMethod("getModule");
    } catch (NoSuchMethodException java8) {
      return;
    }
    Object module = getModule.invoke(owner);
    Class<?> moduleClass = Class.forName("java.lang.Module");
    if (!(Boolean) moduleClass.getMethod("isNamed").invoke(module) || owner.getPackage() == null) return;
    Object mine = getModule.invoke(Game.class);
    if ((Boolean) moduleClass.getMethod("isOpen", String.class, moduleClass).invoke(module, owner.getPackage().getName(), mine)) return;
    Map<String, Set<Object>> opens = new HashMap<>();
    opens.put(owner.getPackage().getName(), Collections.singleton(mine));
    Method redefine = Instrumentation.class.getMethod("redefineModule", moduleClass, Set.class, Map.class, Map.class, Set.class, Map.class);
    redefine.invoke(instrumentation, module, new HashSet<>(), new HashMap<>(), opens, new HashSet<>(), new HashMap<>());
  }
}
