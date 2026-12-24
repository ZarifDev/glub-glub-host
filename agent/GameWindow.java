/** The game's window as the game sees it, which changed place and library along the versions. */
final class GameWindow {
  private static final String LIBRARY = "org.lwjgl.glfw.GLFW";

  private GameWindow() {}

  /** Before Minecraft 1.13 the game itself had what is now the window's. */
  private static Object holder(Object minecraft) throws Exception {
    return Game.hasField(minecraft, "window") ? Game.field(minecraft, "window") : minecraft;
  }

  static boolean isFullscreen(Object minecraft) throws Exception {
    Object holder = holder(minecraft);
    return (Boolean) (Game.hasMethod(holder, "isFullscreen") ? Game.call(holder, "isFullscreen") : Game.field(holder, "fullscreen"));
  }

  static void toggleFullscreen(Object minecraft) throws Exception {
    Object holder = holder(minecraft);
    if (Game.hasMethod(holder, "toggleFullScreen")) Game.call(holder, "toggleFullScreen");
    else Game.call(holder, "setFullscreen", !isFullscreen(minecraft));
  }

  /** It keeps that it was asked to close, and would close as soon as it came back. */
  static void forgetCloseAsked(Object minecraft) throws Exception {
    Object holder = holder(minecraft);
    if (Game.hasField(holder, "shouldClose")) {
      Game.setField(holder, "shouldClose", false);
      return;
    }
    // The library of the oldest versions forgets by itself.
    if (holder == minecraft) return;
    Class<?> library = Class.forName(LIBRARY, false, minecraft.getClass().getClassLoader());
    library.getMethod("glfwSetWindowShouldClose", long.class, boolean.class).invoke(null, Game.call(holder, "getWindow"), false);
  }
}
