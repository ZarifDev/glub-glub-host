/** Windows with nothing but the window of the game. */
final class FakeDesktop implements LanHide.Desktop {
  boolean isVisible = true;
  LauncherWatch launcherWatch;

  @Override public Object ownWindow() { return "window"; }
  @Override public void hide(Object window) { isVisible = false; }
  @Override public void show(Object window) { isVisible = true; }
  @Override public LauncherWatch watchLauncher() { return launcherWatch; }
}
