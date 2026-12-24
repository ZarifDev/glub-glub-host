import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * What the running game calls each of its parts. The agent asks for them by the names the game's authors gave, and the
 * app sends, before anything else, the ones this version and this loader go by. Some games ship with several methods
 * under one short name, told apart by whose they are and what they take.
 */
final class GameNames {
  private static final String ANY_ARGUMENTS = "(*)";

  private static final class Named {
    final String owner, name;
    /** Null for a field. */
    final String takes;

    Named(String owner, String name, String takes) {
      this.owner = owner;
      this.name = name;
      this.takes = takes;
    }

    /** From "owner#field" or "owner#method(type,type)". */
    static Named read(String text) {
      int member = text.indexOf('#'), takes = text.indexOf('(');
      return new Named(text.substring(0, member), text.substring(member + 1, takes < 0 ? text.length() : takes), takes < 0 ? null : text.substring(takes));
    }
  }

  private static volatile Map<String, List<Named>> parts = Collections.emptyMap();
  private static volatile Map<String, List<String>> types = Collections.emptyMap();
  private static final ClassValue<Set<String>> kinds = new ClassValue<Set<String>>() {
    @Override protected Set<String> computeValue(Class<?> type) {
      Set<String> names = new HashSet<>();
      for (Class<?> owner = type; owner != null; owner = owner.getSuperclass()) {
        names.add(owner.getName());
        for (Class<?> contract : owner.getInterfaces()) names.addAll(kinds.get(contract));
      }
      return names;
    }
  };

  private GameNames() {}

  /** From the app: "names", then "asked=" with a member or, after a colon, a class; several when versions differ. Tab separated. */
  static void learn(String line) {
    Map<String, List<Named>> members = new HashMap<>();
    Map<String, List<String>> classes = new HashMap<>();
    String[] lessons = line.split("\t");
    for (int index = 1; index < lessons.length; index++) {
      String[] pair = lessons[index].split("=", 2);
      if (pair[1].startsWith(":")) {
        classes.put(pair[0], Arrays.asList(pair[1].substring(1).split("\\|")));
        continue;
      }
      List<Named> named = new ArrayList<>();
      if (!pair[1].isEmpty()) for (String part : pair[1].split("\\|")) named.add(Named.read(part));
      members.put(pair[0], named);
    }
    parts = members;
    types = classes;
  }

  /** Of a mod loader or a library, which keep their names in every version. */
  private static boolean isForeign(Class<?> type, List<Named> known) {
    if (known == null) return true;
    if (known.isEmpty()) return false;
    for (Named part : known) if (kinds.get(type).contains(part.owner)) return false;
    return true;
  }

  static boolean isField(Class<?> owner, String asked, String name) {
    List<Named> known = parts.get(asked);
    if (isForeign(owner, known)) return name.equals(asked);
    for (Named part : known) if (part.takes == null && part.name.equals(name) && kinds.get(owner).contains(part.owner)) return true;
    return false;
  }

  static boolean isMethod(Class<?> target, String asked, Method method) {
    List<Named> known = parts.get(asked);
    if (isForeign(target, known)) return method.getName().equals(asked);
    for (Named part : known) {
      if (part.takes != null && part.name.equals(method.getName()) && kinds.get(target).contains(part.owner) && (part.takes.equals(ANY_ARGUMENTS) || part.takes.equals(takesOf(method)))) return true;
    }
    return false;
  }

  private static String takesOf(Method method) {
    StringBuilder takes = new StringBuilder("(");
    for (Class<?> type : method.getParameterTypes()) {
      if (takes.length() > 1) takes.append(',');
      takes.append(type.isArray() ? type.getTypeName() : type.getName());
    }
    return takes.append(')').toString();
  }

  static List<String> typesOf(String asked) {
    return types.getOrDefault(asked, Collections.singletonList(asked));
  }

  static boolean isType(Class<?> type, String asked) {
    for (String name : typesOf(asked)) if (kinds.get(type).contains(name)) return true;
    return false;
  }
}
