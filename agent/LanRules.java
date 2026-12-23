import java.util.concurrent.TimeUnit;

/** What the group chose for the open world, on the server thread. Empty is what nobody chose, left to the game. */
final class LanRules {
  // The game undoes the spawning when the difficulty changes, and puts out idle players after a minute at the least.
  private static final long KEEP_INTERVAL = TimeUnit.SECONDS.toNanos(10);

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
    if (!flight.isEmpty()) GlubLanAgent.call(server, "m_129999_", Boolean.parseBoolean(flight));
    if (isIdleChosen) GlubLanAgent.call(server, "m_7196_", idleMinutes);
    keep();
  }

  boolean isDue() {
    return (idleMinutes > 0 || limitsSpawning()) && System.nanoTime() - lastKept >= KEEP_INTERVAL;
  }

  void keep() throws Exception {
    lastKept = System.nanoTime();
    if (idleMinutes > 0) keepHost();
    if (!limitsSpawning()) return;
    boolean monsters = hasMonsters && (Boolean) GlubLanAgent.call(server, "m_7004_");
    boolean animals = hasAnimals && (Boolean) GlubLanAgent.call(server, "m_6998_");
    for (Object level : (Iterable<?>) GlubLanAgent.call(server, "m_129785_")) GlubLanAgent.call(level, "m_46703_", monsters, animals);
  }

  /** With nobody left to spare the host, no one is put out. */
  void release() throws Exception {
    if (idleMinutes > 0) GlubLanAgent.call(server, "m_7196_", 0);
  }

  private boolean limitsSpawning() {
    return !hasMonsters || !hasAnimals;
  }

  /** Put out for being idle, the host would close the world for everyone. */
  private void keepHost() throws Exception {
    Object host = GlubLanAgent.call(GlubLanAgent.call(server, "m_6846_"), "m_11255_", hostName);
    if (host != null) GlubLanAgent.call(host, "m_9243_");
  }
}
