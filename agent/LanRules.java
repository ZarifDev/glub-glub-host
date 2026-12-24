import java.util.concurrent.TimeUnit;

/** What the group chose for the open world, on the server thread. Empty is what nobody chose, left to the game. */
final class LanRules {
  // The game undoes the spawning when the difficulty changes, and puts out idle players after a minute at the least.
  private static final long KEEP_INTERVAL = TimeUnit.SECONDS.toNanos(10);

  static final String PLAYER_LIMIT = "getMaxPlayers";
  private static final String FLIGHT = "allowFlight";
  /** Answered here for the world that is open, and for no other. */
  static final String[] ASKED_OF_SERVER = {PLAYER_LIMIT, FLIGHT};

  private final Object server;
  private final String hostName, flight;
  private final int idleMinutes;
  private final boolean isIdleChosen, hasMonsters, hasAnimals;
  private volatile long lastKept;

  LanRules(Object server, String hostName, String flight, String idleMinutes, String monsters, String animals) {
    this.server = server;
    this.hostName = hostName;
    this.flight = flight;
    this.isIdleChosen = !idleMinutes.isEmpty();
    this.idleMinutes = isIdleChosen ? Integer.parseInt(idleMinutes) : 0;
    this.hasMonsters = !monsters.equals("false");
    this.hasAnimals = !animals.equals("false");
  }

  void start() throws Exception {
    if (!flight.isEmpty()) allowFlight();
    if (isIdleChosen) Game.call(server, "setPlayerIdleTimeout", idleMinutes);
    keep();
  }

  boolean isDue() {
    return (idleMinutes > 0 || limitsSpawning()) && System.nanoTime() - lastKept >= KEEP_INTERVAL;
  }

  void keep() throws Exception {
    lastKept = System.nanoTime();
    if (idleMinutes > 0) keepHost();
    if (!limitsSpawning()) return;
    boolean monsters = hasMonsters && (!Game.hasMethod(server, "isSpawningMonsters") || (Boolean) Game.call(server, "isSpawningMonsters"));
    boolean animals = hasAnimals && (!Game.hasMethod(server, "isSpawningAnimals") || (Boolean) Game.call(server, "isSpawningAnimals"));
    // The latest versions only tell the monsters apart.
    for (Object level : GameWorld.levelsOf(server)) Game.callWith(level, "setSpawnSettings", monsters, animals);
  }

  /** The latest versions no longer keep it, and only ask. */
  private void allowFlight() throws Exception {
    Boolean isAllowed = Boolean.valueOf(flight);
    if (Game.hasMethod(server, "setFlightAllowed")) Game.call(server, "setFlightAllowed", isAllowed);
    else GameHooks.before(server.getClass(), FLIGHT, (asked, args) -> asked == server ? isAllowed : null);
  }

  /** With nobody left to spare the host, no one is put out. */
  void release() throws Exception {
    if (idleMinutes > 0) Game.call(server, "setPlayerIdleTimeout", 0);
  }

  private boolean limitsSpawning() {
    return !hasMonsters || !hasAnimals;
  }

  /** Put out for being idle, the host would close the world for everyone. */
  private void keepHost() throws Exception {
    Object host = Game.call(Game.call(server, "getPlayerList"), "getPlayerByName", hostName);
    if (host != null) Game.call(host, "resetLastActionTime");
  }
}
