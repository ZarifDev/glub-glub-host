import java.lang.instrument.ClassFileTransformer;
import java.lang.instrument.Instrumentation;
import java.lang.reflect.Method;
import java.security.ProtectionDomain;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import org.objectweb.asm.ClassReader;
import org.objectweb.asm.ClassVisitor;
import org.objectweb.asm.ClassWriter;
import org.objectweb.asm.Label;
import org.objectweb.asm.MethodVisitor;
import org.objectweb.asm.Opcodes;
import org.objectweb.asm.Type;

/**
 * Has the running game ask the agent first, at the start of a few of its own methods. No loader's events are needed, so
 * it is the same in any of them, and in the game with none.
 *
 * <p>The game's classes cannot see the agent's, so what they call is kept where both can: among the properties of the
 * Java they share.
 */
final class GameHooks {
  private static final String DESK = "glub.glub.hooks";
  private static final int API = Opcodes.ASM9;
  private static final int FIRST_VERSION_WITH_FRAMES = Opcodes.V1_7;
  private static final String OBJECT = "java/lang/Object";

  interface Hook {
    /** Null lets the game go on; anything else is what the method answers, without running. */
    Object before(Object self, Object[] args) throws Exception;
  }

  // Asked by the game's own threads while another adds to them.
  private static final Map<String, Hook> hooks = new ConcurrentHashMap<>();
  /** By class, then by the method's name and descriptor. */
  private static final Map<Class<?>, Map<String, String>> hooked = new ConcurrentHashMap<>();
  private static Instrumentation instrumentation;

  private GameHooks() {}

  /** What an earlier version of the agent left in the game goes away first. */
  static synchronized void enter(Instrumentation running) throws Exception {
    if (instrumentation != null) return;
    instrumentation = running;
    Object previous = System.getProperties().get(DESK);
    if (previous != null) ((Function<?, ?>) previous).apply(null);
    ClassFileTransformer inserter = new Inserter();
    System.getProperties().put(DESK, (Function<Object[], Object>) (call) -> {
      if (call != null) return ask(call);
      leave(running, inserter);
      return null;
    });
    running.addTransformer(inserter, true);
  }

  private static synchronized void leave(Instrumentation running, ClassFileTransformer inserter) {
    running.removeTransformer(inserter);
    hooks.clear();
    try {
      if (!hooked.isEmpty()) running.retransformClasses(hooked.keySet().toArray(new Class<?>[0]));
    } catch (Exception | LinkageError error) {
      // What stays in the game finds nobody to ask and goes on.
      error.printStackTrace();
    }
  }

  private static Object ask(Object[] call) {
    Hook hook = hooks.get((String) call[0]);
    if (hook == null) return null;
    Object[] args = new Object[call.length - 2];
    System.arraycopy(call, 2, args, 0, args.length);
    try {
      return hook.before(call[1], args);
    } catch (Throwable error) {
      // The game goes on as it would without this.
      error.printStackTrace();
      return null;
    }
  }

  /** The class is the one that has the method's code. Asked again, the hook replaces the one before. */
  static synchronized void before(Class<?> type, String asked, Hook hook) throws Exception {
    Method method = Game.findMethod(type, asked);
    if (method == null) throw new NoSuchMethodException(type.getName() + "." + asked);
    insert(method.getDeclaringClass(), method, asked, hook);
  }

  /** What stays in the game finds nobody to ask. It would also keep in memory whatever it knew of. */
  static void forget(String asked) {
    hooks.remove(asked);
  }

  private static void insert(Class<?> owner, Method method, String id, Hook hook) throws Exception {
    hooks.put(id, hook);
    String place = method.getName() + Type.getMethodDescriptor(method);
    if (id.equals(hooked.computeIfAbsent(owner, (ignored) -> new ConcurrentHashMap<>()).put(place, id))) return;
    instrumentation.retransformClasses(owner);
  }

  /** Every one of this name the class has, as versions add ways into the same thing. */
  static synchronized void beforeEach(Class<?> type, String asked, Hook hook) throws Exception {
    boolean isThere = false;
    for (Method method : type.getDeclaredMethods()) {
      if (!GameNames.isMethod(type, asked, method)) continue;
      insert(type, method, asked, hook);
      isThere = true;
    }
    if (!isThere) throw new NoSuchMethodException(type.getName() + "." + asked);
  }

  private static final class Inserter implements ClassFileTransformer {
    @Override public byte[] transform(ClassLoader loader, String name, Class<?> type, ProtectionDomain domain, byte[] code) {
      Map<String, String> places = type == null ? null : hooked.get(type);
      if (places == null || hooks.isEmpty()) return null;
      try {
        return insertInto(code, places);
      } catch (Throwable error) {
        // Java says nothing of what goes wrong here.
        error.printStackTrace();
        return null;
      }
    }
  }

  static byte[] insertInto(byte[] code, Map<String, String> places) {
    ClassReader reader = new ClassReader(code);
    ClassWriter writer = new ClassWriter(reader, ClassWriter.COMPUTE_MAXS);
    reader.accept(new ClassVisitor(API, writer) {
      private boolean hasFrames;

      @Override public void visit(int version, int access, String name, String signature, String parent, String[] contracts) {
        hasFrames = (version & 0xffff) >= FIRST_VERSION_WITH_FRAMES;
        super.visit(version, access, name, signature, parent, contracts);
      }

      @Override public MethodVisitor visitMethod(int access, String name, String descriptor, String signature, String[] exceptions) {
        MethodVisitor method = super.visitMethod(access, name, descriptor, signature, exceptions);
        String id = places.get(name + descriptor);
        return id == null ? method : new MethodVisitor(API, method) {
          @Override public void visitCode() {
            super.visitCode();
            insertQuestion(mv, id, (access & Opcodes.ACC_STATIC) != 0, descriptor, hasFrames);
          }
        };
      }
    }, 0);
    return writer.toByteArray();
  }

  /** Works only on the stack: a variable of its own would change what the game's code says of the ones it has. */
  private static void insertQuestion(MethodVisitor code, String id, boolean isStatic, String descriptor, boolean hasFrames) {
    Label somebody = new Label(), answered = new Label(), goOn = new Label();
    code.visitMethodInsn(Opcodes.INVOKESTATIC, "java/lang/System", "getProperties", "()Ljava/util/Properties;", false);
    code.visitLdcInsn(DESK);
    code.visitMethodInsn(Opcodes.INVOKEVIRTUAL, "java/util/Properties", "get", "(Ljava/lang/Object;)Ljava/lang/Object;", false);
    leaveWhenNull(code, somebody, goOn, hasFrames);
    code.visitTypeInsn(Opcodes.CHECKCAST, "java/util/function/Function");
    pushCall(code, id, isStatic, Type.getArgumentTypes(descriptor));
    code.visitMethodInsn(Opcodes.INVOKEINTERFACE, "java/util/function/Function", "apply", "(Ljava/lang/Object;)Ljava/lang/Object;", true);
    leaveWhenNull(code, answered, goOn, hasFrames);
    giveBack(code, Type.getReturnType(descriptor));
    code.visitLabel(goOn);
    if (hasFrames) code.visitFrame(Opcodes.F_SAME, 0, null, 0, null);
    // Keeps this place apart from one the game's own code may start with.
    code.visitInsn(Opcodes.NOP);
  }

  private static void leaveWhenNull(MethodVisitor code, Label present, Label goOn, boolean hasFrames) {
    code.visitInsn(Opcodes.DUP);
    code.visitJumpInsn(Opcodes.IFNONNULL, present);
    code.visitInsn(Opcodes.POP);
    code.visitJumpInsn(Opcodes.GOTO, goOn);
    code.visitLabel(present);
    if (hasFrames) code.visitFrame(Opcodes.F_SAME1, 0, null, 1, new Object[] {OBJECT});
  }

  private static void pushCall(MethodVisitor code, String id, boolean isStatic, Type[] taken) {
    pushNumber(code, taken.length + 2);
    code.visitTypeInsn(Opcodes.ANEWARRAY, OBJECT);
    code.visitInsn(Opcodes.DUP);
    pushNumber(code, 0);
    code.visitLdcInsn(id);
    code.visitInsn(Opcodes.AASTORE);
    int variable = 0;
    if (!isStatic) {
      code.visitInsn(Opcodes.DUP);
      pushNumber(code, 1);
      code.visitVarInsn(Opcodes.ALOAD, variable++);
      code.visitInsn(Opcodes.AASTORE);
    }
    for (int index = 0; index < taken.length; index++) {
      code.visitInsn(Opcodes.DUP);
      pushNumber(code, index + 2);
      code.visitVarInsn(taken[index].getOpcode(Opcodes.ILOAD), variable);
      box(code, taken[index]);
      code.visitInsn(Opcodes.AASTORE);
      variable += taken[index].getSize();
    }
  }

  private static void pushNumber(MethodVisitor code, int number) {
    code.visitIntInsn(Opcodes.BIPUSH, number);
  }

  private static String boxOf(Type type) {
    switch (type.getSort()) {
      case Type.BOOLEAN: return "java/lang/Boolean";
      case Type.CHAR: return "java/lang/Character";
      case Type.BYTE: return "java/lang/Byte";
      case Type.SHORT: return "java/lang/Short";
      case Type.INT: return "java/lang/Integer";
      case Type.LONG: return "java/lang/Long";
      case Type.FLOAT: return "java/lang/Float";
      case Type.DOUBLE: return "java/lang/Double";
      default: return null;
    }
  }

  private static void box(MethodVisitor code, Type type) {
    String box = boxOf(type);
    if (box != null) code.visitMethodInsn(Opcodes.INVOKESTATIC, box, "valueOf", "(" + type.getDescriptor() + ")L" + box + ";", false);
  }

  private static void giveBack(MethodVisitor code, Type type) {
    if (type.getSort() == Type.VOID) {
      code.visitInsn(Opcodes.POP);
      code.visitInsn(Opcodes.RETURN);
      return;
    }
    String box = boxOf(type);
    code.visitTypeInsn(Opcodes.CHECKCAST, box != null ? box : type.getInternalName());
    if (box != null) code.visitMethodInsn(Opcodes.INVOKEVIRTUAL, box, type.getClassName() + "Value", "()" + type.getDescriptor(), false);
    code.visitInsn(type.getOpcode(Opcodes.IRETURN));
  }
}
