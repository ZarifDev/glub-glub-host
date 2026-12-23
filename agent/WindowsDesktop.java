import java.lang.reflect.Method;
import java.util.Locale;
import java.util.Optional;

/** Windows as seen through the library the game itself comes with. */
final class WindowsDesktop implements LauncherWatch.Desktop {
  private static final String LIBRARY = "com.sun.jna.";
  private static final int LEFT_BUTTON = 0x01;
  private static final int RIGHT_BUTTON = 0x02;
  private static final int ENTER = 0x0D;
  /** Left-handed players swap the buttons. */
  private static final int[] PRESSES = {LEFT_BUTTON, RIGHT_BUTTON, ENTER};

  private final Object windows;
  private final Method frontWindow;
  private final Method processOf;
  private final Method stateOf;
  private final Class<?> number;

  WindowsDesktop(ClassLoader loader) throws Exception {
    Class<?> functions = Class.forName(LIBRARY + "platform.win32.User32", true, loader);
    number = Class.forName(LIBRARY + "ptr.IntByReference", true, loader);
    windows = functions.getField("INSTANCE").get(null);
    frontWindow = functions.getMethod("GetForegroundWindow");
    processOf = functions.getMethod("GetWindowThreadProcessId", frontWindow.getReturnType(), number);
    stateOf = functions.getMethod("GetAsyncKeyState", int.class);
  }

  @Override public boolean isPressing() throws Exception {
    boolean isPressing = false;
    // All of them, since asking is also what clears the ones already told.
    for (int press : PRESSES) isPressing |= (Short) stateOf.invoke(windows, press) != 0;
    return isPressing;
  }

  @Override public Object frontWindow() throws Exception {
    return frontWindow.invoke(windows);
  }

  @Override public String programOf(Object window) throws Exception {
    Object process = number.getConstructor().newInstance();
    processOf.invoke(windows, window, process);
    long id = ((Integer) number.getMethod("getValue").invoke(process)).longValue();
    return programOf((Optional<?>) processes().getMethod("of", long.class).invoke(null, id));
  }

  /**
   * The program that opened this game, or null when it is gone or cannot be told from others: Windows itself, or the
   * same Java the games run on.
   */
  static String launcher() throws Exception {
    Object game = processes().getMethod("current").invoke(null);
    String program = programOf((Optional<?>) processes().getMethod("parent").invoke(game));
    String system = System.getenv("SystemRoot");
    if (program == null || program.equalsIgnoreCase(programOf(Optional.of(game)))) return null;
    boolean isWindows = system != null && program.toLowerCase(Locale.ROOT).startsWith(system.toLowerCase(Locale.ROOT) + "\\");
    return isWindows ? null : program;
  }

  private static String programOf(Optional<?> process) throws Exception {
    if (!process.isPresent()) return null;
    Object details = processes().getMethod("info").invoke(process.get());
    return (String) ((Optional<?>) Class.forName("java.lang.ProcessHandle$Info").getMethod("command").invoke(details)).orElse(null);
  }

  /** By name, as Java 8 does not have it. */
  private static Class<?> processes() throws ClassNotFoundException {
    return Class.forName("java.lang.ProcessHandle");
  }
}
