import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.List;
import java.util.function.Consumer;

/**
 * Closing the game while it hosts only takes its window away: the server lives in the same program, and to everyone
 * else the host is one more player who left. The app brings the window back, or closes the world and then the game.
 *
 * <p>This acts before the game announces it is closing, because mods take themselves apart at that and would be
 * broken when the host came back.
 */
final class LanHide {
  /** Nobody is watching: enough for the game's own tasks, and next to nothing for the processor. */
  private static final long HIDDEN_FRAME_MILLISECONDS = 100;
  private static final String QUIT_LABEL = "menu.quit";
  private static final String SAVING = "Saindo do mundo";

  private enum Window { SHOWN, LEAVING_FULLSCREEN, HIDDEN }

  private static volatile Window window = Window.SHOWN;
  private static volatile boolean wantsShow;
  private static volatile Consumer<String> app = (line) -> {};
  private static boolean wasFullscreen;
  private static Class<?> glfw;
  private static long handle;
  private static Method closeAsked;

  private LanHide() {}

  /** The one question asked at every frame is ready beforehand; the rest is looked up when it happens. */
  static void prepare(Object minecraft) throws Exception {
    glfw = Class.forName("org.lwjgl.glfw.GLFW", false, minecraft.getClass().getClassLoader());
    handle = (Long) GlubLanAgent.call(GlubLanAgent.field(minecraft, "f_90990_"), "m_85439_");
    closeAsked = glfw.getMethod("glfwWindowShouldClose", long.class);
  }

  /** Who is told when the window goes and comes back. */
  static void report(Consumer<String> listener) {
    app = listener;
  }

  static void show() {
    wantsShow = true;
  }

  /** On the game's thread, before it looks at whether its window was closed. */
  static void beforeFrame(Object minecraft) throws Exception {
    if (window == Window.SHOWN) {
      if (!LanStay.isWatching() || !(Boolean) closeAsked.invoke(null, handle)) return;
      setCloseAsked(false);
      // Halfway back, neither side holds the world: closing now would end it for everyone.
      if (LanStay.isReturning()) return;
      boolean isGone = false;
      try {
        isGone = close(minecraft);
      } finally {
        // Whatever went wrong, the player still gets to close the game.
        if (!isGone) setCloseAsked(true);
      }
      return;
    }
    if (wantsShow) {
      bringBack(minecraft);
      LanStay.askReturn();
      return;
    }
    if (LanStay.heldServer() == null) {
      // The world is over: the game goes the way it was first asked to.
      window = Window.SHOWN;
      GlubLanAgent.call(minecraft, "m_91395_");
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

  private static boolean closeOrReport(Object minecraft) {
    try {
      return close(minecraft);
    } catch (Exception error) {
      error.printStackTrace();
      return false;
    }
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
  }

  private static void rest(Object minecraft) throws Exception {
    GlubLanAgent.setField(minecraft, "f_91079_", true);
    GlubLanAgent.call(GlubLanAgent.field(minecraft, "f_91043_"), "m_120405_");
    Thread.sleep(HIDDEN_FRAME_MILLISECONDS);
  }

  private static void bringBack(Object minecraft) throws Exception {
    wantsShow = false;
    window = Window.SHOWN;
    GlubLanAgent.setField(minecraft, "f_91079_", false);
    if (wasFullscreen) toggleFullscreen(minecraft);
    onWindow("glfwShowWindow");
    onWindow("glfwFocusWindow");
    app.accept("shown");
  }

  /** The button that quits the game, on whatever screen it is, hides it instead while there is a world to keep. */
  static void watchQuitButtons(Object minecraft, List<?> widgets) throws Exception {
    ClassLoader loader = minecraft.getClass().getClassLoader();
    Class<?> button = Class.forName("net.minecraft.client.gui.components.Button", false, loader);
    Object quit = GlubLanAgent.call(Class.forName("net.minecraft.network.chat.Component", false, loader), "m_237115_", QUIT_LABEL);
    String label = (String) GlubLanAgent.call(quit, "getString");
    for (Object widget : widgets) {
      if (!button.isInstance(widget) || !label.equals(GlubLanAgent.call(GlubLanAgent.call(widget, "m_6035_"), "getString"))) continue;
      Field press = GlubLanAgent.find(button, "f_93717_");
      Object usual = press.get(widget);
      if (Proxy.isProxyClass(usual.getClass())) continue;
      press.set(widget, Proxy.newProxyInstance(press.getType().getClassLoader(), new Class<?>[] {press.getType()}, (proxy, method, args) -> {
        if (method.getDeclaringClass() == Object.class) return method.invoke(usual, args);
        if (LanStay.isWatching() && closeOrReport(minecraft)) return null;
        method.setAccessible(true);
        return method.invoke(usual, args);
      }));
    }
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
