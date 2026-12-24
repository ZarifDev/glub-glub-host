/** What the player sees, wherever each version keeps it. */
final class GameScreens {
  private GameScreens() {}

  /** Who shows them: the game itself, or the part of it that later versions gave the task to. */
  static Object keeper(Object minecraft) throws Exception {
    return Game.hasMethod(minecraft, "setScreen") ? minecraft : Game.field(minecraft, "gui");
  }

  static Object current(Object minecraft) throws Exception {
    return Game.field(keeper(minecraft), "screen");
  }

  static Object overlay(Object minecraft) throws Exception {
    Object keeper = keeper(minecraft);
    if (Game.hasField(keeper, "overlay")) return Game.field(keeper, "overlay");
    // The oldest versions show nothing over a screen.
    return Game.hasMethod(keeper, "overlay") ? Game.call(keeper, "overlay") : null;
  }

  static void show(Object minecraft, Object screen) throws Exception {
    Game.call(keeper(minecraft), "setScreen", screen);
  }

  static Object text(ClassLoader loader, String words) throws Exception {
    Class<?> component = Game.load(loader, "Component");
    return Game.hasMethod(component, "literal") ? Game.call(component, "literal", words) : Game.construct(loader, "TextComponent", words);
  }

  static Object message(Object minecraft, String words) throws Exception {
    ClassLoader loader = minecraft.getClass().getClassLoader();
    return Game.construct(loader, "MessageScreen", text(loader, words));
  }

  static Object refusal(Object minecraft, Object parent, String title, String reason) throws Exception {
    ClassLoader loader = minecraft.getClass().getClassLoader();
    // Before Minecraft 1.17 the title was plain words.
    boolean isPlain = Game.isMadeWith(Game.load(loader, "DisconnectedScreen"), String.class);
    return Game.construct(loader, "DisconnectedScreen", parent, isPlain ? title : text(loader, title), text(loader, reason));
  }
}
