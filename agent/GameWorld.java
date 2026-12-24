import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

/** What a world writes down about itself. */
final class GameWorld {
  private static final float NANOS_PER_MILLISECOND = 1_000_000;

  private GameWorld() {}

  /** Whether it can already say what world it is. */
  static boolean isKnown(Object server) throws Exception {
    if (Game.hasMethod(server, "getWorldData")) return true;
    for (Object level : levelsOf(server)) if (level != null) return true;
    return false;
  }

  /** Before Minecraft 1.16 each dimension kept it, the first one for all. */
  static Object dataOf(Object server) throws Exception {
    if (Game.hasMethod(server, "getWorldData")) return Game.call(server, "getWorldData");
    return Game.call(levelsOf(server).iterator().next(), "getLevelData");
  }

  static Iterable<?> levelsOf(Object server) throws Exception {
    if (Game.hasMethod(server, "getAllLevels")) return (Iterable<?>) Game.call(server, "getAllLevels");
    Object[] levels = (Object[]) Game.field(server, "levels");
    return levels == null ? Collections.emptyList() : Arrays.asList(levels);
  }

  static String nameOf(Object server) throws Exception {
    return (String) Game.call(dataOf(server), "getLevelName");
  }

  /** Before Minecraft 1.9 the list was only kept, with no one to ask. */
  static List<?> playersIn(Object players) throws Exception {
    return (List<?>) (Game.hasMethod(players, "getPlayers") ? Game.call(players, "getPlayers") : Game.field(players, "players"));
  }

  static void saveData(Object server, Object world) throws Exception {
    Object storage = Game.hasField(server, "storageSource") ? Game.field(server, "storageSource") : null;
    if (storage != null && Game.hasMethod(storage, "saveDataTag")) Game.callWith(storage, "saveDataTag", Game.call(server, "registryAccess"), world);
    // The blocks go along, as this version has no way to write it alone.
    else Game.callWith(server, "saveAllChunks", true);
  }

  static float averageTickMillis(Object server) throws Exception {
    if (Game.hasMethod(server, "getAverageTickTime")) return (Float) Game.call(server, "getAverageTickTime");
    if (Game.hasMethod(server, "getAverageTickTimeNanos")) return (Long) Game.call(server, "getAverageTickTimeNanos") / NANOS_PER_MILLISECOND;
    long[] ticks = (long[]) Game.field(server, "tickTimes");
    long total = 0;
    for (long tick : ticks) total += tick;
    return total / NANOS_PER_MILLISECOND / ticks.length;
  }

  /** Opens it to others. Answers whether the port was free. */
  static boolean publish(Object server, int port) throws Exception {
    Method publish = Game.findMethod(server.getClass(), "publishServer");
    if (publish == null) return publishOld(server, port);
    // The first thing it takes is the visitors' game mode, which stays as it is, or in newer games who may see the world.
    return (Boolean) Game.call(server, "publishServer", Game.constant(publish.getParameterTypes()[0], "LAN"), false, port);
  }

  /** Before Minecraft 1.13 the game picked the port by itself, so what it does with it is done here. */
  private static boolean publishOld(Object server, int port) throws Exception {
    try {
      Game.callWith(Game.call(server, "getConnection"), "addEndpoint", port);
    } catch (InvocationTargetException taken) {
      taken.getCause().printStackTrace();
      return false;
    }
    Game.setField(server, "isPublic", true);
    return true;
  }

  /** Later ones only end by themselves when their owner's player is there. */
  static void close(Object server) throws Exception {
    if (Game.hasField(server, "running")) Game.setField(server, "running", false);
    else Game.call(server, "halt", false);
  }
}
