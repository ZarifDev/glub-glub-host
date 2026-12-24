import java.lang.reflect.Method;
import java.util.Locale;

/** Windows as seen through the library the game itself comes with, which all but the oldest versions have. */
final class WindowsDesktop implements LauncherWatch.Desktop, LanHide.Desktop {
  private static final String LIBRARY = "com.sun.jna.";
  private static final String WINDOWS = "user32";
  private static final String SYSTEM = "kernel32";
  private static final int LIMITED_QUESTIONS = 0x1000;
  private static final int MAX_PATH_LETTERS = 1024;
  private static final int PROCESSES = 0x2;
  /** Windows' own record of a process, in a 64-bit program. */
  private static final int PROCESS_ENTRY_BYTES = 568;
  private static final long PROCESS_ID_PLACE = 8;
  private static final long PARENT_ID_PLACE = 32;
  private static final int LEFT_BUTTON = 0x01;
  private static final int RIGHT_BUTTON = 0x02;
  private static final int ENTER = 0x0D;
  /** Left-handed players swap the buttons. */
  private static final int[] PRESSES = {LEFT_BUTTON, RIGHT_BUTTON, ENTER};
  private static final int HIDDEN = 0;
  private static final int SHOWN = 5;
  private static final long ON_TOP = -1;
  private static final long NOT_ON_TOP = -2;
  /** Neither moved nor resized. */
  private static final int SAME_PLACE = 0x0003;

  private static final int RECTANGLE_BYTES = 16;
  private static final long LEFT_PLACE = 0;
  private static final long TOP_PLACE = 4;
  private static final long RIGHT_PLACE = 8;
  private static final long BOTTOM_PLACE = 12;

  private final Class<?> pointer;
  private final Class<?> number;
  private final Class<?> memory;
  private final Method find;
  private final Method invoke;
  private final String launcher;

  static boolean isThere(ClassLoader loader) {
    try {
      Class.forName(LIBRARY + "Function", false, loader);
      return true;
    } catch (ClassNotFoundException older) {
      return false;
    }
  }

  WindowsDesktop(ClassLoader loader) throws Exception {
    pointer = Class.forName(LIBRARY + "Pointer", true, loader);
    number = Class.forName(LIBRARY + "ptr.IntByReference", true, loader);
    memory = Class.forName(LIBRARY + "Memory", true, loader);
    Class<?> function = Class.forName(LIBRARY + "Function", true, loader);
    find = function.getMethod("getFunction", String.class, String.class);
    invoke = function.getMethod("invoke", Class.class, Object[].class);
    launcher = findLauncher();
  }

  @SuppressWarnings("unchecked")
  private <T> T ask(String library, Class<T> answer, String name, Object... args) throws Exception {
    return (T) invoke.invoke(find.invoke(null, library, name), answer, args);
  }

  @Override public boolean isPressing() throws Exception {
    boolean isPressing = false;
    // All of them, since asking is also what clears the ones already told.
    for (int press : PRESSES) isPressing |= ask(WINDOWS, Integer.class, "GetAsyncKeyState", press).shortValue() != 0;
    return isPressing;
  }

  @Override public Object frontWindow() throws Exception {
    return ask(WINDOWS, pointer, "GetForegroundWindow");
  }

  @Override public String programOf(Object window) throws Exception {
    return programOf(processOf(window));
  }

  private int processOf(Object window) throws Exception {
    Object process = newNumber();
    ask(WINDOWS, Integer.class, "GetWindowThreadProcessId", window, process);
    return valueOf(process);
  }

  private String programOf(int process) throws Exception {
    Object opened = ask(SYSTEM, pointer, "OpenProcess", LIMITED_QUESTIONS, 0, process);
    if (opened == null) return null;
    try {
      Object path = newMemory(2L * MAX_PATH_LETTERS);
      Object length = newNumber();
      number.getMethod("setValue", int.class).invoke(length, MAX_PATH_LETTERS);
      if (ask(SYSTEM, Integer.class, "QueryFullProcessImageNameW", opened, 0, path, length) == 0) return null;
      return new String((char[]) pointer.getMethod("getCharArray", long.class, int.class).invoke(path, 0L, valueOf(length)));
    } finally {
      ask(SYSTEM, Integer.class, "CloseHandle", opened);
    }
  }

  private int ownProcess() throws Exception {
    return ask(SYSTEM, Integer.class, "GetCurrentProcessId");
  }

  /** Which process started another, or 0 when the list has it no more. */
  private int parentOf(int child) throws Exception {
    Object processes = ask(SYSTEM, pointer, "CreateToolhelp32Snapshot", PROCESSES, 0);
    try {
      Object entry = newMemory(PROCESS_ENTRY_BYTES);
      pointer.getMethod("setInt", long.class, int.class).invoke(entry, 0L, PROCESS_ENTRY_BYTES);
      for (int hasMore = ask(SYSTEM, Integer.class, "Process32FirstW", processes, entry); hasMore != 0; hasMore = ask(SYSTEM, Integer.class, "Process32NextW", processes, entry)) {
        if (numberIn(entry, PROCESS_ID_PLACE) == child) return numberIn(entry, PARENT_ID_PLACE);
      }
      return 0;
    } finally {
      ask(SYSTEM, Integer.class, "CloseHandle", processes);
    }
  }

  private int numberIn(Object memory, long place) throws Exception {
    return (Integer) pointer.getMethod("getInt", long.class).invoke(memory, place);
  }

  private Object newMemory(long bytes) throws Exception {
    Object memory = this.memory.getConstructor(long.class).newInstance(bytes);
    pointer.getMethod("clear", long.class).invoke(memory, bytes);
    return memory;
  }

  private Object newNumber() throws Exception {
    return number.getConstructor().newInstance();
  }

  private int valueOf(Object known) throws Exception {
    return (Integer) number.getMethod("getValue").invoke(known);
  }

  /** The window of this very game, while it is shown: the largest, as Windows adds small ones of its own to any program. */
  @Override public Object ownWindow() throws Exception {
    int own = ownProcess();
    Object largest = null;
    long most = 0;
    for (Object window = next(null); window != null; window = next(window)) {
      if (processOf(window) != own || ask(WINDOWS, Integer.class, "IsWindowVisible", window) == 0) continue;
      long size = sizeOf(window);
      if (size <= most) continue;
      largest = window;
      most = size;
    }
    return largest;
  }

  private long sizeOf(Object window) throws Exception {
    Object edges = newMemory(RECTANGLE_BYTES);
    ask(WINDOWS, Integer.class, "GetWindowRect", window, edges);
    long width = numberIn(edges, RIGHT_PLACE) - numberIn(edges, LEFT_PLACE);
    long height = numberIn(edges, BOTTOM_PLACE) - numberIn(edges, TOP_PLACE);
    return width * height;
  }

  private Object next(Object window) throws Exception {
    return ask(WINDOWS, pointer, "FindWindowExW", null, window, null, null);
  }

  @Override public void hide(Object window) throws Exception {
    ask(WINDOWS, Integer.class, "ShowWindow", window, HIDDEN);
  }

  /** Windows may refuse the focus to a program that is not in use, and the game would open behind the launcher. */
  @Override public void show(Object window) throws Exception {
    ask(WINDOWS, Integer.class, "ShowWindow", window, SHOWN);
    for (long place : new long[] {ON_TOP, NOT_ON_TOP}) {
      ask(WINDOWS, Integer.class, "SetWindowPos", window, pointer.getMethod("createConstant", long.class).invoke(null, place), 0, 0, 0, 0, SAME_PLACE);
    }
    ask(WINDOWS, Integer.class, "SetForegroundWindow", window);
  }

  /**
   * The program that opened this game, or null when it is gone or cannot be told from others: Windows itself, or the
   * same Java the games run on.
   */
  private String findLauncher() throws Exception {
    int own = ownProcess();
    int parent = parentOf(own);
    String program = parent == 0 ? null : programOf(parent);
    String system = System.getenv("SystemRoot");
    if (program == null || program.equalsIgnoreCase(programOf(own))) return null;
    boolean isWindows = system != null && program.toLowerCase(Locale.ROOT).startsWith(system.toLowerCase(Locale.ROOT) + "\\");
    return isWindows ? null : program;
  }

  @Override public LauncherWatch watchLauncher() {
    return launcher == null ? null : new LauncherWatch(this, launcher);
  }
}
