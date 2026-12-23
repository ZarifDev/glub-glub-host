/**
 * To the launcher a hidden game is still open, so it does not open another. Whoever uses it wants the game, and that is
 * all that can be told of any launcher: some open a window when asked to play again, others only have a dead button.
 */
final class LauncherWatch {
  /** Closing or minimizing the launcher is a click in it too, and it is gone right after. */
  private static final long STAYING_MILLISECONDS = 700;

  interface Desktop {
    /** The window in use, or null while there is none. */
    Object frontWindow() throws Exception;
    /** The program a window belongs to, or null when it is not told. */
    String programOf(Object window) throws Exception;
    /** A click or the key that stands for one, now or since last asked. */
    boolean isPressing() throws Exception;
  }

  private final Desktop desktop;
  private final String launcher;
  private Object lastWindow;
  private boolean isLauncherInFront;
  private boolean wasPressing;
  private Long usedAt;

  LauncherWatch(Desktop desktop, String launcher) {
    this.desktop = desktop;
    this.launcher = launcher;
  }

  boolean isGameWanted(long now) throws Exception {
    Object window = desktop.frontWindow();
    if (window == null) return false;
    if (!window.equals(lastWindow)) arriveAt(window);
    if (!isLauncherInFront) return false;
    boolean isPressing = desktop.isPressing();
    if (isPressing && !wasPressing && usedAt == null) usedAt = now;
    wasPressing = isPressing;
    return usedAt != null && now - usedAt >= STAYING_MILLISECONDS;
  }

  private void arriveAt(Object window) throws Exception {
    lastWindow = window;
    isLauncherInFront = launcher.equalsIgnoreCase(desktop.programOf(window));
    if (!isLauncherInFront) {
      usedAt = null;
      return;
    }
    // The click that brought it to the front is not one in it.
    desktop.isPressing();
    wasPressing = true;
  }
}
