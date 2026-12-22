import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Optional;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

/**
 * Keeps the group's world open when its host leaves it, in the same game, so nobody needs a second server. The game
 * closes a world for two reasons: its server sees the owner log out, and the player's side waits for it to end. Here
 * the server loses its owner and the player's side forgets the server, both only at the moment of leaving.
 *
 * <p>While held, no other world may be entered: Forge renumbers blocks for the whole game on every other connection,
 * which would corrupt the one still open. The host comes back through the game's own inner connection.
 */
final class LanStay {
  private static final String SCREENS = "net.minecraft.client.gui.screens.";
  /** Where a player goes to enter a world: it takes them back to theirs. */
  private static final Set<String> WORLD_MENUS = screens("worldselection.SelectWorldScreen", "worldselection.CreateWorldScreen", "multiplayer.JoinMultiplayerScreen");
  /** Already on the way into another one, with no menu before it: the held world has to end first. */
  private static final Set<String> OTHER_WORLDS = screens("ConnectScreen", "GenericDirtMessageScreen", "LevelLoadingScreen");
  private static final String FAILED_CONNECTION = SCREENS + "DisconnectedScreen";
  private static final long RETURN_MILLISECONDS = 60_000;
  private static final long END_LOOK_MILLISECONDS = 50;
  private static final String RETURNING = "Voltando ao mundo";

  private static volatile Object game;
  /** The world the app looks after. Without one, leaving closes it as the game always did. */
  private static volatile Object watched;
  /** The world left open, with nobody of this game in it. */
  private static volatile Object held;
  /** Who hosts, for when they come back. */
  private static volatile Object owner;
  private static volatile boolean wantsReturn;
  private static volatile long returningSince;
  private static volatile boolean hasReturnFailed;
  private static boolean isListening;
  static ModListeners mods;
  /** The host is out and the mods were not told. */
  private static boolean isLeavingUntold;

  private LanStay() {}

  private static Set<String> screens(String... names) {
    Set<String> found = new HashSet<>();
    for (String name : names) found.add(SCREENS + name);
    return Collections.unmodifiableSet(found);
  }

  /** On the game's thread, once the world is shared. */
  static void watch(Object minecraft, Object server) throws Exception {
    game = minecraft;
    listen(minecraft);
    // Tried beforehand: failing halfway through leaving would leave the game waiting for a world that stays.
    if (!isLeavingUntold) {
      mods.hush();
      mods.hearAgain();
    }
    LanHide.prepare(minecraft);
    // Asked at every frame, so nothing is looked up by name there.
    Field playedServer = GlubLanAgent.find(minecraft.getClass(), "f_91007_");
    GameLoop.listen(minecraft, new GameLoop.Listener() {
      @Override public void beforeFrame() throws Exception {
        settleMods();
        LanHide.beforeFrame(minecraft);
      }

      @Override public void afterFrame() throws Exception { LanHide.afterFrame(minecraft); }

      @Override public void beforeLeaving() throws Exception {
        if (watched != null) holdIfLeft(minecraft, playedServer);
        // A return that fails leaves the world all the same.
        if (isReturning()) hushMods();
      }
    });
    watched = server;
  }

  static void unwatch() {
    watched = null;
  }

  static boolean isWatching() {
    return watched != null;
  }

  static Object heldServer() throws Exception {
    Object server = held;
    if (server != null && hasEnded(server)) held = server = null;
    return server;
  }

  private static boolean hasEnded(Object server) {
    try {
      return (Boolean) GlubLanAgent.call(server, "m_129782_");
    } catch (Exception error) {
      throw new IllegalStateException(error);
    }
  }

  /** The host, also while the world is held and has no owner. */
  static Object ownerOf(Object server) throws Exception {
    Object known = GlubLanAgent.call(server, "m_236731_");
    return known == null && server == held ? owner : known;
  }

  static void setOwner(Object server, Object profile) throws Exception {
    GlubLanAgent.call(server, "m_236740_", profile);
  }

  static boolean hasWorldToKeep() throws Exception {
    return isStaying(watched);
  }

  private static boolean isStaying(Object server) throws Exception {
    // Asked to close, by the app or by the game: that goes on as usual.
    return server != null && server == watched && (Boolean) GlubLanAgent.call(server, "m_130010_");
  }

  /** Once per game: these outlive every session of the app in it. */
  private static void listen(Object minecraft) throws Exception {
    if (isListening) return;
    ClassLoader loader = minecraft.getClass().getClassLoader();
    Object bus = Class.forName("net.minecraftforge.common.MinecraftForge", false, loader).getField("EVENT_BUS").get(null);
    mods = new ModListeners(bus, Class.forName("net.minecraftforge.client.event.ClientPlayerNetworkEvent$LoggingOut", false, loader),
        Class.forName("net.minecraftforge.event.TickEvent$ClientTickEvent", false, loader), Class.forName("net.minecraftforge.event.TickEvent$RenderTickEvent", false, loader));
    subscribe(loader, "net.minecraftforge.event.entity.player.PlayerEvent$PlayerLoggedOutEvent", (event) -> loggedOut(GlubLanAgent.call(event, "getEntity")));
    subscribe(loader, "net.minecraftforge.event.GameShuttingDownEvent", (event) -> quit());
    subscribe(loader, "net.minecraftforge.client.event.ScreenEvent$Opening", (event) -> {
      Object screen = GlubLanAgent.call(event, "getNewScreen");
      if (screen == null || GlubLanAgent.field(minecraft, "f_91073_") != null) return;
      if (opens(screen.getClass().getName())) GlubLanAgent.call(event, "setCanceled", true);
    });
    mods.holdBack(Class.forName("net.minecraftforge.event.GameShuttingDownEvent", false, loader), LanHide::letsClose);
    // For a game that ends without saying so.
    Runtime.getRuntime().addShutdownHook(new Thread(LanStay::end, "glub-glub-lan-end"));
    isListening = true;
  }

  private interface Listener {
    void hear(Object event) throws Exception;
  }

  private static void subscribe(ClassLoader loader, String event, Listener listener) throws Exception {
    Class<?> priority = Class.forName("net.minecraftforge.eventbus.api.EventPriority", false, loader);
    Object bus = Class.forName("net.minecraftforge.common.MinecraftForge", false, loader).getField("EVENT_BUS").get(null);
    Consumer<Object> guarded = (heard) -> {
      try {
        listener.hear(heard);
      } catch (Exception error) {
        // The game goes on as it would without this.
        error.printStackTrace();
      }
    };
    GlubLanAgent.call(bus, "addListener", priority.getField("HIGHEST").get(null), false, Class.forName(event, false, loader), guarded);
  }

  /** On the server's thread, before it checks whether the one leaving is its owner. */
  static void loggedOut(Object player) throws Exception {
    Object server = watched;
    if (!isStaying(server) || !(Boolean) GlubLanAgent.call(server, "m_7779_", GlubLanAgent.call(player, "m_36316_"))) return;
    owner = GlubLanAgent.call(server, "m_236731_");
    setOwner(server, null);
    try {
      forgetOwnersCharacter(server, player);
    } catch (Exception error) {
      // With its owner the world closes now, and an old character is never left behind.
      setOwner(server, owner);
      throw error;
    }
  }

  /**
   * The game keeps a copy of the owner's character inside level.dat. Left there, it would later replace the newer one
   * of the host's own file, which is written first.
   */
  private static void forgetOwnersCharacter(Object server, Object player) throws Exception {
    Object players = GlubLanAgent.call(server, "m_6846_");
    GlubLanAgent.call(players, "m_6765_", player);
    GlubLanAgent.setField(players, "f_120001_", null);
    Object world = GlubLanAgent.call(server, "m_129910_");
    GlubLanAgent.setField(world, "f_78455_", null);
    GlubLanAgent.call(GlubLanAgent.field(server, "f_129744_"), "m_78290_", GlubLanAgent.call(server, "m_206579_"), world, null);
  }

  /** On the game's thread, right before it takes the server it will wait for, which nothing else tells. */
  private static void holdIfLeft(Object minecraft, Field playedServer) throws Exception {
    Object server = playedServer.get(minecraft);
    if (server == null) return;
    Object listener = GlubLanAgent.call(minecraft, "m_91403_");
    if (listener == null || (Boolean) GlubLanAgent.call(GlubLanAgent.call(listener, "m_104910_"), "m_129536_") || !isStaying(server)) return;
    // One asked for a world that is gone must not pull the host into this one.
    wantsReturn = false;
    endReturn();
    held = server;
    playedServer.set(minecraft, null);
    hushMods();
  }

  private static void hushMods() throws Exception {
    mods.hush();
    isLeavingUntold = true;
  }

  /** On the game's thread: the host is back, or the world is over and it is time to tell. */
  private static void settleMods() throws Exception {
    if (!isLeavingUntold || isReturning() || heldServer() != null) return;
    isLeavingUntold = false;
    mods.hearAgain();
    if (GlubLanAgent.field(game, "f_91074_") == null) mods.tellHostLeft();
  }

  /** Answers whether the player goes back to their world instead of to the screen of this class. */
  static boolean opens(String name) throws Exception {
    if (isReturning()) {
      hasReturnFailed |= name.equals(FAILED_CONNECTION);
      return WORLD_MENUS.contains(name);
    }
    if (heldServer() == null) return false;
    if (OTHER_WORLDS.contains(name)) end();
    if (!WORLD_MENUS.contains(name)) return false;
    askReturn();
    return true;
  }

  static void askReturn() {
    wantsReturn = true;
  }

  /** The game closes a world still being played by itself; one it no longer knows of, or not yet again, it does not. */
  static void quit() {
    Object server = watched;
    unwatch();
    if (isReturning()) held = server;
    endReturn();
    end();
  }

  /** Saves and closes the held world, and waits for it. */
  static void end() {
    try {
      if (game == null) return;
      boolean isGameThread = (Boolean) GlubLanAgent.call(game, "m_18695_");
      Object server = heldServer();
      if (server != null) {
        GlubLanAgent.call(server, "m_7570_", false);
        BooleanSupplier isOver = () -> hasEnded(server);
        // The game's own way to wait: a mod saving its part on the server may need something from this thread.
        if (isGameThread) GlubLanAgent.call(game, "m_18701_", isOver);
        else while (!isOver.getAsBoolean()) Thread.sleep(END_LOOK_MILLISECONDS);
      }
      // Before whatever comes next: another world, or the end of the game.
      if (isGameThread) settleMods();
    } catch (Exception error) {
      error.printStackTrace();
    }
  }

  static boolean isReturnAsked() throws Exception {
    return wantsReturn && heldServer() != null;
  }

  /** On the server's thread, so that whoever comes next is let in as its owner, with their own identity. */
  static void expectOwner(Object server) throws Exception {
    // A server running late may still be saying goodbye, which would take the owner away again.
    if (GlubLanAgent.call(GlubLanAgent.call(server, "m_6846_"), "m_11255_", GlubLanAgent.call(owner, "getName")) != null) return;
    wantsReturn = false;
    hasReturnFailed = false;
    returningSince = System.currentTimeMillis();
    setOwner(server, owner);
  }

  /** On the game's thread: the same steps it takes after starting a world of its own. */
  static void connect(Object minecraft, Object server) throws Exception {
    ClassLoader loader = minecraft.getClass().getClassLoader();
    Object title = GlubLanAgent.field(minecraft, "f_91080_");
    GlubLanAgent.call(minecraft, "m_91152_", messageScreen(minecraft, RETURNING));
    GlubLanAgent.setField(minecraft, "f_91007_", server);
    GlubLanAgent.setField(minecraft, "f_91010_", true);
    held = null;
    Object address = GlubLanAgent.call(GlubLanAgent.call(server, "m_129919_"), "m_9708_");
    Object connection = GlubLanAgent.call(Class.forName("net.minecraft.network.Connection", false, loader), "m_129493_", address);
    Consumer<Object> ignoreProgress = (status) -> {};
    GlubLanAgent.call(connection, "m_129505_", construct(loader, "net.minecraft.client.multiplayer.ClientHandshakePacketListenerImpl",
        connection, minecraft, null, title, false, null, ignoreProgress));
    Object login = Class.forName("net.minecraft.network.ConnectionProtocol", false, loader).getField("LOGIN").get(null);
    GlubLanAgent.call(connection, "m_129512_", construct(loader, "net.minecraft.network.protocol.handshake.ClientIntentionPacket", address.toString(), 0, login));
    Object user = GlubLanAgent.call(minecraft, "m_91094_");
    GlubLanAgent.call(connection, "m_129512_", construct(loader, "net.minecraft.network.protocol.login.ServerboundHelloPacket",
        GlubLanAgent.call(user, "m_92546_"), Optional.ofNullable(GlubLanAgent.call(user, "m_240411_"))));
    GlubLanAgent.setField(minecraft, "f_91009_", connection);
  }

  static Object messageScreen(Object minecraft, String words) throws Exception {
    ClassLoader loader = minecraft.getClass().getClassLoader();
    Object message = GlubLanAgent.call(Class.forName("net.minecraft.network.chat.Component", false, loader), "m_237113_", words);
    return construct(loader, SCREENS + "GenericDirtMessageScreen", message);
  }

  static boolean isReturning() {
    return returningSince != 0;
  }

  static boolean hasReturnFailed() {
    return isReturning() && (hasReturnFailed || System.currentTimeMillis() - returningSince > RETURN_MILLISECONDS);
  }

  static void failReturn() {
    hasReturnFailed = true;
  }

  static void endReturn() {
    returningSince = 0;
  }

  /** On the game's thread: a return that did not work leaves the world held, to be tried again. */
  static void giveUpReturn(Object minecraft, Object server) throws Exception {
    held = server;
    GlubLanAgent.setField(minecraft, "f_91007_", null);
    GlubLanAgent.setField(minecraft, "f_91010_", false);
    endReturn();
    // No screen at all is the title: the one shown while going back has no way out.
    GlubLanAgent.call(minecraft, "m_91152_", (Object) null);
  }

  private static Object construct(ClassLoader loader, String name, Object... args) throws Exception {
    Class<?> type = Class.forName(name, false, loader);
    for (Constructor<?> candidate : type.getDeclaredConstructors()) {
      if (!GlubLanAgent.accepts(candidate.getParameterTypes(), args)) continue;
      GlubLanAgent.open(type);
      candidate.setAccessible(true);
      return candidate.newInstance(args);
    }
    throw new NoSuchMethodException(name + Arrays.toString(args));
  }
}
