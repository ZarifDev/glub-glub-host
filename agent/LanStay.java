import java.util.function.BooleanSupplier;

/**
 * Keeps the group's world open when its host leaves it, in the same game, so nobody needs a second server. The game
 * closes a world for two reasons: its server sees the owner log out, and the player's side waits for it to end. Here
 * the server loses its owner and the player's side forgets the server, both only at the moment of leaving.
 *
 * <p>While held, no other world may be entered: loaders renumber blocks for the whole game on every other connection,
 * which would corrupt the one still open. The host comes back through the game's own inner connection.
 */
final class LanStay {
  /** Where a player goes to open a world: it takes them back to theirs. */
  private static final String[] WORLD_MENUS = {"SelectWorldScreen", "CreateWorldScreen"};
  /** Already on the way into another one, with no menu before it: the held world has to end first. */
  private static final String[] OTHER_WORLDS = {"MessageScreen", "LevelLoadingScreen"};
  private static final String FAILED_CONNECTION = "DisconnectedScreen";
  private static final long RETURN_MILLISECONDS = 60_000;
  private static final long END_LOOK_MILLISECONDS = 50;
  private static final String RETURNING = "Voltando ao mundo";

  private static volatile Object game;
  /** The world the app looks after. Without one, leaving closes it as the game always did. */
  private static volatile Object watched;
  /** The world left open, with nobody of this game in it. */
  private static volatile Object held;
  /** Left without its owner, until the player's side lets go of it too. */
  private static volatile Object ownerless;
  /** Who hosts, for when they come back. */
  private static volatile Object owner;
  /** The profile they came in with. */
  private static volatile Object ownerProfile;
  private static volatile boolean wantsReturn;
  private static volatile long returningSince;
  private static volatile boolean hasReturnFailed;
  private static boolean isListening;
  static ModListeners mods = ModListeners.NONE;
  /** From when the game starts leaving until it has nothing of the world left. */
  private static boolean isLeaving;
  /** The host is out and the mods were not told. */
  private static boolean isLeavingUntold;

  private LanStay() {}

  /** On the game's thread, once the world is shared. */
  static void watch(Object minecraft, Object server) throws Exception {
    game = minecraft;
    listen(minecraft, server);
    // Tried beforehand: failing halfway through leaving would leave the game waiting for a world that stays.
    if (!isLeavingUntold) {
      mods.hush();
      mods.hearAgain();
    }
    LanHide.prepare(minecraft);
    watched = server;
  }

  static void unwatch() {
    watched = null;
  }

  static Object heldServer() throws Exception {
    adoptOwnerless();
    Object server = held;
    if (server != null && hasEnded(server)) held = server = null;
    return server;
  }

  /**
   * A mod that quits faster takes the server from the game its own way, ahead of what is asked here. With no owner
   * nobody would ever close it, so whichever way the game let go of it, it is held.
   */
  private static synchronized void adoptOwnerless() throws Exception {
    Object server = ownerless;
    if (server == null || held == server || isReturning()) return;
    if (Game.field(game, "singleplayerServer") == server) return;
    ownerless = null;
    held = server;
  }

  private static boolean hasEnded(Object server) {
    try {
      return (Boolean) Game.call(server, "isShutdown");
    } catch (Exception error) {
      throw new IllegalStateException(error);
    }
  }

  /** The host, also while the world is held and has no owner. */
  static Object ownerOf(Object server) throws Exception {
    Object known = WorldOwner.of(server);
    return known == null && server == held ? owner : known;
  }

  static boolean hasWorldToKeep() throws Exception {
    return isStaying(watched);
  }

  private static boolean isStaying(Object server) throws Exception {
    // Asked to close, by the app or by the game: that goes on as usual.
    return server != null && server == watched && (Boolean) Game.call(server, "isRunning");
  }

  /** Once per game: these outlive every session of the app in it. */
  private static void listen(Object minecraft, Object server) throws Exception {
    if (isListening) return;
    Class<?> client = minecraft.getClass();
    mods = ModListeners.of(client.getClassLoader());
    GameHooks.before(Game.call(server, "getPlayerList").getClass(), "remove", (players, args) -> {
      loggedOut(args[0]);
      return null;
    });
    GameHooks.beforeEach(client, "leaveLevel", (self, args) -> {
      leaving(self);
      return null;
    });
    GameHooks.before(client, "runTick", (self, args) -> {
      beforeFrame(self);
      return null;
    });
    GameHooks.before(client, "stop", (self, args) -> LanHide.letsClose() ? null : Boolean.TRUE);
    Class<?> watchdog = Game.find(client.getClassLoader(), "ClientShutdownWatchdog");
    if (watchdog != null) GameHooks.before(watchdog, "startShutdownWatchdog", (self, args) -> LanHide.isOnlyHiding() ? Boolean.TRUE : null);
    LanDoor.listen(minecraft);
    // For a game that ends without saying so.
    Runtime.getRuntime().addShutdownHook(new Thread(LanStay::end, "glub-glub-lan-end"));
    isListening = true;
  }

  static void beforeFrame(Object minecraft) throws Exception {
    if (isLeaving && Game.field(minecraft, "player") == null) isLeaving = false;
    settleMods();
    LanHide.beforeFrame(minecraft);
  }

  /** On the server's thread, before it checks whether the one leaving is its owner. */
  static void loggedOut(Object player) throws Exception {
    Object server = watched;
    if (!isStaying(server)) return;
    Object leavingOwner = WorldOwner.of(server);
    Object profile = Game.call(player, "getGameProfile");
    if (leavingOwner == null || !WorldOwner.nameOf(leavingOwner).equalsIgnoreCase(WorldOwner.nameOf(profile))) return;
    owner = leavingOwner;
    ownerProfile = profile;
    WorldOwner.set(server, null);
    try {
      forgetOwnersCharacter(server, player);
      ownerless = server;
    } catch (Exception error) {
      // With its owner the world closes now, and an old character is never left behind.
      WorldOwner.set(server, owner);
      throw error;
    }
  }

  /**
   * The game keeps a copy of the owner's character inside level.dat. Left there, it would later replace the newer one
   * of the host's own file, which is written first.
   */
  private static void forgetOwnersCharacter(Object server, Object player) throws Exception {
    Object players = Game.call(server, "getPlayerList");
    Game.call(players, "save", player);
    if (Game.hasField(players, "playerData")) Game.setField(players, "playerData", null);
    Object world = GameWorld.dataOf(server);
    if (Game.hasField(world, "loadedPlayerTag")) Game.setField(world, "loadedPlayerTag", null);
    GameWorld.saveData(server, world);
  }

  /** On the game's thread, right before it takes the server it will wait for. */
  static void leaving(Object minecraft) throws Exception {
    if (watched != null) holdIfLeft(minecraft);
    // A return that fails leaves the world all the same.
    if (isReturning()) hushMods();
  }

  private static void holdIfLeft(Object minecraft) throws Exception {
    Object server = Game.field(minecraft, "singleplayerServer");
    if (server == null) return;
    Object listener = Game.call(minecraft, "getConnection");
    if (listener == null || (Boolean) Game.call(Game.call(listener, "getConnection"), "isConnected") || !isStaying(server)) return;
    // One asked for a world that is gone must not pull the host into this one.
    wantsReturn = false;
    endReturn();
    held = server;
    ownerless = null;
    isLeaving = true;
    Game.setField(minecraft, "singleplayerServer", null);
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
    if (Game.field(game, "player") == null) mods.tellHostLeft();
  }

  /** Answers whether the player goes back to their world instead of to this screen. */
  static boolean opens(Class<?> screen) throws Exception {
    if (isReturning()) {
      hasReturnFailed |= GameNames.isType(screen, FAILED_CONNECTION);
      return isAny(screen, WORLD_MENUS);
    }
    // The screens of leaving are the same as the ones of entering.
    if (isLeaving || heldServer() == null) return false;
    if (isAny(screen, OTHER_WORLDS)) end();
    if (!isAny(screen, WORLD_MENUS)) return false;
    askReturn();
    return true;
  }

  private static boolean isAny(Class<?> screen, String[] asked) {
    for (String name : asked) if (GameNames.isType(screen, name)) return true;
    return false;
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
      boolean isGameThread = (Boolean) Game.call(game, "isSameThread");
      Object server = heldServer();
      if (server != null) {
        GameWorld.close(server);
        BooleanSupplier isOver = () -> hasEnded(server);
        // The game's own way to wait: a mod saving its part on the server may need something from this thread.
        if (isGameThread && Game.hasMethod(game, "managedBlock")) Game.call(game, "managedBlock", isOver);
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
    if (Game.call(Game.call(server, "getPlayerList"), "getPlayerByName", WorldOwner.nameOf(owner)) != null) return;
    wantsReturn = false;
    hasReturnFailed = false;
    returningSince = System.currentTimeMillis();
    ownerless = null;
    WorldOwner.set(server, owner);
  }

  /** On the game's thread: the same steps it takes after starting a world of its own. */
  static void connect(Object minecraft, Object server) throws Exception {
    ClassLoader loader = minecraft.getClass().getClassLoader();
    GameScreens.show(minecraft, GameScreens.message(minecraft, RETURNING));
    Game.setField(minecraft, "singleplayerServer", server);
    Game.setField(minecraft, "isLocalServer", true);
    held = null;
    Object address = Game.call(Game.call(server, "getConnection"), "startMemoryChannel");
    Object connection = Game.call(Game.load(loader, "Connection"), "connectToLocalServer", address);
    Object listener = Game.construct(loader, "ClientHandshakePacketListenerImpl", connection, minecraft);
    if (Game.hasMethod(connection, "initiateServerboundPlayConnection")) {
      Game.callWith(connection, "initiateServerboundPlayConnection", address.toString(), listener, address);
    } else {
      Game.call(connection, "setListener", listener);
      Object login = Game.constant(Game.load(loader, "ConnectionProtocol"), "LOGIN");
      Game.callWith(connection, "send", Game.construct(loader, "ClientIntentionPacket", address.toString(), login));
    }
    Game.callWith(connection, "send", Game.construct(loader, "ServerboundHelloPacket", WorldOwner.nameOf(ownerProfile), ownerProfile, WorldOwner.idOf(ownerProfile)));
    Game.setField(minecraft, "pendingConnection", connection);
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
    Game.setField(minecraft, "singleplayerServer", null);
    Game.setField(minecraft, "isLocalServer", false);
    endReturn();
    // No screen at all is the title: the one shown while going back has no way out.
    GameScreens.show(minecraft, null);
  }
}
