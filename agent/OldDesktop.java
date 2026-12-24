import java.lang.reflect.Method;

/** The window through the drawing library of the oldest versions, which come with nothing that talks to Windows. */
final class OldDesktop implements LanHide.Desktop {
  private static final int HIDDEN = 0;
  private static final int SHOWN = 5;

  private final Object display;
  private final Method showWindow;

  OldDesktop(ClassLoader loader) throws Exception {
    Class<?> library = Class.forName("org.lwjgl.opengl.Display", false, loader);
    display = Game.call(library, "getImplementation");
    showWindow = Game.method(display.getClass(), "showWindow", long.class, int.class);
  }

  @Override public Object ownWindow() throws Exception {
    return Game.call(display, "getHwnd");
  }

  @Override public void hide(Object window) throws Exception {
    showWindow.invoke(null, window, HIDDEN);
  }

  @Override public void show(Object window) throws Exception {
    showWindow.invoke(null, window, SHOWN);
    Game.method(display.getClass(), "setForegroundWindow", long.class).invoke(null, window);
  }

  /** Only the app brings this one back. */
  @Override public LauncherWatch watchLauncher() {
    return null;
  }
}
