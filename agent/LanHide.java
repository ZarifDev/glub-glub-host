import java.util.function.Consumer;

/**
 * Closing the game while it hosts only takes its window away: the server lives in the same program, and to everyone
 * else the host is one more player who left. The app brings the window back, or closes the world and then the game.
 *
 * <p>Every way out of the game, from the window, a key or a button of any mod, asks the game itself to close, and
 * there it is held back. The mods are not told, because they take themselves apart and would be broken when the host
 * came back.
 */
final class LanHide {
  /** Nobody is watching: enough for the game's own tasks, and next to nothing for the processor. */
  private static final long HIDDEN_FRAME_MILLISECONDS = 100;
  private static final String SAVING = "Saindo do mundo";
  private static final int KEPT_ON_TOP = 0x00020007;

  private enum Window { SHOWN, LEAVING_FULLSCREEN, HIDDEN }

  private static volatile Window window = Window.SHOWN;
  private static volatile boolean wantsShow;
  private static volatile Consumer<String> app = (line) -> {};
  private static boolean wasFullscreen;
  private static Class<?> glfw;
  private static long handle;
  private static boolean isCloseAsked;
  private static boolean isLettingGo;
  private static ClassLoader loader;
  private static volatile String launcher;
  private static LauncherWatch launcherWatch;

  private LanHide() {}

  /** As early as possible: some launchers close once the game is open. */
  static void rememberLauncher() {
    try {
      if (launcher == null) launcher = WindowsDesktop.launcher();
    } catch (ClassNotFoundException olderJava) {
      // The app still brings the game back.
    } catch (Exception error) {
      error.printStackTrace();
    }
  }

  static void prepare(Object minecraft) throws Exception {
    loader = minecraft.getClass().getClassLoader();
    glfw = Class.forName("org.lwjgl.glfw.GLFW", false, loader);
    handle = (Long) GlubLanAgent.call(GlubLanAgent.field(minecraft, "f_90990_"), "m_85439_");
    isLettingGo = false;
  }

  /** Who is told when the window goes and comes back. */
  static void report(Consumer<String> listener) {
    app = listener;
  }

  static void show() {
    wantsShow = true;
  }

  /** Answers whether the game may close now, as it is about to. */
  static boolean letsClose() throws Exception {
    if (isLettingGo || !LanStay.hasWorldToKeep()) return true;
    isCloseAsked = true;
    return false;
  }

  /** On the game's thread, before it checks whether it goes on. */
  static void afterFrame(Object minecraft) throws Exception {
    if (!isCloseAsked) return;
    isCloseAsked = false;
    GlubLanAgent.setField(minecraft, "f_91019_", true);
    setCloseAsked(false);
    // Halfway back, neither side holds the world: closing now would end it for everyone.
    if (window != Window.SHOWN || LanStay.isReturning()) return;
    boolean isGone = false;
    try {
      isGone = close(minecraft);
    } finally {
      // Whatever went wrong, the player still gets to close the game.
      if (!isGone) letGo(minecraft);
    }
  }

  private static void letGo(Object minecraft) throws Exception {
    isLettingGo = true;
    window = Window.SHOWN;
    GlubLanAgent.call(minecraft, "m_91395_");
  }

  static void beforeFrame(Object minecraft) throws Exception {
    if (window == Window.SHOWN) return;
    boolean isWorldHeld = LanStay.heldServer() != null;
    if (wantsShow || isWorldHeld && isWantedFromLauncher()) {
      bringBack(minecraft);
      LanStay.askReturn();
      return;
    }
    if (!isWorldHeld) {
      // The world is over: the game goes the way it was first asked to.
      letGo(minecraft);
      return;
    }
    if (window == Window.LEAVING_FULLSCREEN && !isExclusive()) hide();
    if (window == Window.HIDDEN) rest(minecraft);
  }

  /** Answers whether the window goes away instead of the game. */
  private static boolean close(Object minecraft) throws Exception {
    if (GlubLanAgent.field(minecraft, "f_91073_") != null) leaveWorld(minecraft);
    if (LanStay.heldServer() == null) return false;
    wantsShow = false;
    wasFullscreen = isExclusive();
    // Windows does not hide a window that owns the whole screen; it gives it up at the end of a frame.
    if (wasFullscreen) toggleFullscreen(minecraft);
    window = Window.LEAVING_FULLSCREEN;
    if (!wasFullscreen) hide();
    app.accept("hidden");
    return true;
  }

  /** The same steps as the button that goes back to the title. */
  private static void leaveWorld(Object minecraft) throws Exception {
    GlubLanAgent.call(GlubLanAgent.field(minecraft, "f_91073_"), "m_7462_");
    GlubLanAgent.call(minecraft, "m_91320_", LanStay.messageScreen(minecraft, SAVING));
    GlubLanAgent.call(minecraft, "m_91152_", (Object) null);
  }

  private static void hide() throws Exception {
    window = Window.HIDDEN;
    onWindow("glfwHideWindow");
    launcherWatch = watchLauncher();
  }

  private static LauncherWatch watchLauncher() {
    if (launcher == null) return null;
    try {
      return new LauncherWatch(new WindowsDesktop(loader), launcher);
    } catch (Exception | LinkageError error) {
      error.printStackTrace();
      return null;
    }
  }

  private static boolean isWantedFromLauncher() {
    try {
      return launcherWatch != null && launcherWatch.isGameWanted(System.currentTimeMillis());
    } catch (Exception | LinkageError error) {
      launcherWatch = null;
      error.printStackTrace();
      return false;
    }
  }

  private static void rest(Object minecraft) throws Exception {
    GlubLanAgent.setField(minecraft, "f_91079_", true);
    GlubLanAgent.call(GlubLanAgent.field(minecraft, "f_91043_"), "m_120405_");
    Thread.sleep(HIDDEN_FRAME_MILLISECONDS);
  }

  private static void bringBack(Object minecraft) throws Exception {
    wantsShow = false;
    launcherWatch = null;
    window = Window.SHOWN;
    GlubLanAgent.setField(minecraft, "f_91079_", false);
    if (wasFullscreen) toggleFullscreen(minecraft);
    onWindow("glfwShowWindow");
    // Windows may refuse the focus to a program that is not in use, and the game would open behind the launcher.
    keepOnTop(true);
    keepOnTop(false);
    onWindow("glfwFocusWindow");
    app.accept("shown");
  }

  private static void keepOnTop(boolean isKept) throws Exception {
    glfw.getMethod("glfwSetWindowAttrib", long.class, int.class, int.class).invoke(null, handle, KEPT_ON_TOP, isKept ? 1 : 0);
  }

  private static void setCloseAsked(boolean isAsked) throws Exception {
    glfw.getMethod("glfwSetWindowShouldClose", long.class, boolean.class).invoke(null, handle, isAsked);
  }

  private static boolean isExclusive() throws Exception {
    return (Long) onWindow("glfwGetWindowMonitor") != 0;
  }

  private static void toggleFullscreen(Object minecraft) throws Exception {
    GlubLanAgent.call(GlubLanAgent.field(minecraft, "f_90990_"), "m_85438_");
  }

  private static Object onWindow(String name) throws Exception {
    return glfw.getMethod(name, long.class).invoke(null, handle);
  }
}
