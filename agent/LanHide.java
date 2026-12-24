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

  interface Desktop {
    Object ownWindow() throws Exception;
    void hide(Object window) throws Exception;
    void show(Object window) throws Exception;
    /** Null when there is no launcher to watch. */
    LauncherWatch watchLauncher() throws Exception;
  }

  private enum Window { SHOWN, LEAVING_FULLSCREEN, HIDDEN }

  private static volatile Window window = Window.SHOWN;
  private static volatile boolean wantsShow;
  private static volatile Consumer<String> app = (line) -> {};
  private static boolean wasFullscreen;
  private static Object own;
  private static boolean isCloseAsked;
  /** Asked at a moment when nothing can be done about it. */
  private static boolean isRefusing;
  private static boolean isLettingGo;
  static Desktop desktop;
  private static LauncherWatch launcherWatch;

  private LanHide() {}

  /** As early as possible: some launchers close once the game is open. */
  static void meetDesktop(ClassLoader loader) throws Exception {
    if (desktop == null) desktop = WindowsDesktop.isThere(loader) ? new WindowsDesktop(loader) : new OldDesktop(loader);
  }

  static void prepare(Object minecraft) throws Exception {
    meetDesktop(minecraft.getClass().getClassLoader());
    isLettingGo = false;
  }

  /** Who is told when the window goes and comes back. */
  static void report(Consumer<String> listener) {
    app = listener;
  }

  static void show() {
    wantsShow = true;
  }

  /** On the game's thread, asked to close. Answers whether it may. */
  static boolean letsClose() throws Exception {
    // Halfway back, neither side holds the world: closing now would end it for everyone.
    if (!isLettingGo && (window != Window.SHOWN || LanStay.isReturning())) {
      isRefusing = true;
      return false;
    }
    if (isLettingGo || !LanStay.hasWorldToKeep()) {
      LanStay.quit();
      return true;
    }
    isCloseAsked = true;
    return false;
  }

  /** Later versions end by force a game that takes long to close, counting from when its window was asked to. */
  static boolean isOnlyHiding() throws Exception {
    return !isLettingGo && LanStay.hasWorldToKeep();
  }

  static void beforeFrame(Object minecraft) throws Exception {
    if (isRefusing) {
      isRefusing = false;
      GameWindow.forgetCloseAsked(minecraft);
    }
    if (isCloseAsked) {
      isCloseAsked = false;
      boolean isGone = false;
      try {
        GameWindow.forgetCloseAsked(minecraft);
        isGone = close(minecraft);
      } finally {
        // Whatever went wrong, the player still gets to close the game.
        if (!isGone) letGo(minecraft);
      }
      return;
    }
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
    if (window == Window.LEAVING_FULLSCREEN && !GameWindow.isFullscreen(minecraft)) hide();
    if (window == Window.HIDDEN) rest(minecraft);
  }

  private static void letGo(Object minecraft) throws Exception {
    isLettingGo = true;
    window = Window.SHOWN;
    Game.call(minecraft, "stop");
  }

  /** Answers whether the window goes away instead of the game. */
  private static boolean close(Object minecraft) throws Exception {
    if (Game.field(minecraft, "level") != null) leaveWorld(minecraft);
    if (LanStay.heldServer() == null) return false;
    wantsShow = false;
    own = desktop.ownWindow();
    if (own == null) return false;
    wasFullscreen = GameWindow.isFullscreen(minecraft);
    // Windows does not hide a window that owns the whole screen; it gives it up at the end of a frame.
    if (wasFullscreen) GameWindow.toggleFullscreen(minecraft);
    window = Window.LEAVING_FULLSCREEN;
    if (!wasFullscreen) hide();
    app.accept("hidden");
    return true;
  }

  /** The same steps as the button that goes back to the title. */
  private static void leaveWorld(Object minecraft) throws Exception {
    Object saving = GameScreens.message(minecraft, SAVING);
    Game.callWith(Game.field(minecraft, "level"), "disconnectLevel", GameScreens.text(minecraft.getClass().getClassLoader(), SAVING));
    Game.callWith(minecraft, "clearLevel", saving);
    GameScreens.show(minecraft, null);
  }

  private static void hide() throws Exception {
    window = Window.HIDDEN;
    desktop.hide(own);
    try {
      launcherWatch = desktop.watchLauncher();
    } catch (Exception | LinkageError error) {
      // The app still brings the game back.
      error.printStackTrace();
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
    setDrawing(minecraft, false);
    Game.call(Game.field(minecraft, "soundManager"), "stopSounds");
    Thread.sleep(HIDDEN_FRAME_MILLISECONDS);
  }

  /** The latest versions no longer have a way not to draw, and only slow down. */
  private static void setDrawing(Object minecraft, boolean isDrawing) throws Exception {
    if (Game.hasField(minecraft, "noRender")) Game.setField(minecraft, "noRender", !isDrawing);
  }

  private static void bringBack(Object minecraft) throws Exception {
    wantsShow = false;
    launcherWatch = null;
    window = Window.SHOWN;
    setDrawing(minecraft, true);
    if (wasFullscreen) GameWindow.toggleFullscreen(minecraft);
    desktop.show(own);
    app.accept("shown");
  }
}
