package org.lwjgl.glfw;

/** One window, as Windows keeps it: it cannot be hidden while it owns the whole screen. */
public class GLFW {
  public static boolean isCloseAsked, isVisible = true, isExclusive, isOnTop;

  public static boolean glfwWindowShouldClose(long window) { return isCloseAsked; }
  public static void glfwSetWindowShouldClose(long window, boolean isAsked) { isCloseAsked = isAsked; }
  public static long glfwGetWindowMonitor(long window) { return isExclusive ? 1 : 0; }
  public static void glfwHideWindow(long window) { if (!isExclusive) isVisible = false; }
  public static void glfwShowWindow(long window) { isVisible = true; }
  public static void glfwFocusWindow(long window) {}
  public static void glfwSetWindowAttrib(long window, int attribute, int value) { isOnTop = value == 1; }
}
