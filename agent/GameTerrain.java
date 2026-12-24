import java.lang.reflect.Method;
import java.util.List;
import java.util.concurrent.CompletableFuture;

/** Resolves the whole contract before submitting any work. */
final class GameTerrain implements LanTerrain.Engine {
  private final Method spectator, source, border, minX, minZ, maxX, maxZ, schedule;
  private final GamePart level, x, z;
  private final Object noise;
  private final LanCombat combat;

  GameTerrain(ClassLoader loader) throws Exception {
    combat = new LanCombat(loader);
    Class<?> player = Game.load(loader, "ServerPlayer");
    Class<?> world = Game.load(loader, "ServerLevel");
    Class<?> cache = Game.load(loader, "ServerChunkCache");
    Class<?> status = Game.load(loader, "ChunkStatus");
    spectator = Game.method(player, "isSpectator");
    level = new GamePart(player, "level");
    x = new GamePart(player, "x");
    z = new GamePart(player, "z");
    source = Game.method(world, "getChunkSource");
    border = Game.method(world, "getWorldBorder");
    Class<?> limits = border.getReturnType();
    minX = Game.method(limits, "getMinX");
    minZ = Game.method(limits, "getMinZ");
    maxX = Game.method(limits, "getMaxX");
    maxZ = Game.method(limits, "getMaxZ");
    noise = Game.find(status, "NOISE").get(null);
    // The public wrapper waits on the server thread. Its scheduling step returns the future immediately.
    schedule = Game.method(cache, "getChunkFutureMainThread", int.class, int.class, status, boolean.class);
    if (schedule.getReturnType() != CompletableFuture.class) throw new NoSuchMethodException(schedule.getName());
  }

  public void collect(Object server, LanTerrain terrain) throws Exception {
    if (!(Boolean) Game.call(server, "isRunning") || !terrain.hasHeadroom(GameWorld.averageTickMillis(server))) return;
    Object list = Game.call(server, "getPlayerList");
    int distance = (Integer) Game.call(list, "getViewDistance");
    List<?> online = GameWorld.playersIn(list);
    if (combat.active(online)) return;
    for (Object player : online) {
      if ((Boolean) spectator.invoke(player)) continue;
      terrain.track(player, level.of(player), (Double) x.of(player), (Double) z.of(player), distance);
    }
  }

  public CompletableFuture<?> prepare(Object world, int chunkX, int chunkZ) throws Exception {
    Object cache = source.invoke(world);
    if (cache.getClass() != schedule.getDeclaringClass()) return null;
    Object limits = border.invoke(world);
    int firstX = chunkX * LanTerrain.CHUNK_WIDTH;
    int firstZ = chunkZ * LanTerrain.CHUNK_WIDTH;
    int lastOffset = LanTerrain.CHUNK_WIDTH - 1;
    if (firstX <= (Double) minX.invoke(limits) || firstZ <= (Double) minZ.invoke(limits)
        || firstX + lastOffset >= (Double) maxX.invoke(limits) || firstZ + lastOffset >= (Double) maxZ.invoke(limits)) return null;
    // No new ticket. The game can decline the request or reuse another player's pending generation.
    return (CompletableFuture<?>) schedule.invoke(cache, chunkX, chunkZ, noise, false);
  }
}
