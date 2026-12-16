import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.List;
import java.util.concurrent.CompletableFuture;

/** Forge 1.20.1. Resolve the whole contract before submitting any work. */
final class ForgeTerrain implements LanTerrain.Engine {
  private final Method players, view, tickTime, running, playerList, spectator, level, x, z;
  private final Method source, border, contains, schedule;
  private final Object noise;
  private final LanCombat combat;

  ForgeTerrain(ClassLoader loader) throws Exception {
    combat = new LanCombat(loader);
    Class<?> server = type(loader, "server.MinecraftServer");
    Class<?> list = type(loader, "server.players.PlayerList");
    Class<?> player = type(loader, "server.level.ServerPlayer");
    Class<?> entity = type(loader, "world.entity.Entity");
    Class<?> world = type(loader, "server.level.ServerLevel");
    Class<?> bounds = type(loader, "world.level.border.WorldBorder");
    Class<?> cache = type(loader, "server.level.ServerChunkCache");
    Class<?> status = type(loader, "world.level.chunk.ChunkStatus");
    playerList = method(server, "m_6846_");
    running = method(server, "m_130010_");
    tickTime = method(server, "m_129903_");
    players = method(list, "m_11314_");
    view = method(list, "m_11312_");
    spectator = method(player, "m_5833_");
    level = method(entity, "m_9236_");
    x = method(entity, "m_20185_");
    z = method(entity, "m_20189_");
    source = method(world, "m_7726_");
    border = method(type(loader, "world.level.Level"), "m_6857_");
    contains = method(bounds, "m_156093_", double.class, double.class);
    Field stage = status.getDeclaredField("f_62318_");
    stage.setAccessible(true);
    noise = stage.get(null);
    // The public wrapper waits on the server thread. Its scheduling step returns the future immediately.
    schedule = method(cache, "m_8456_", int.class, int.class, status, boolean.class);
    if (schedule.getReturnType() != CompletableFuture.class) throw new NoSuchMethodException(schedule.getName());
  }

  private static Class<?> type(ClassLoader loader, String name) throws Exception {
    Class<?> type = Class.forName("net.minecraft." + name, false, loader);
    GlubLanAgent.open(type);
    return type;
  }

  private static Method method(Class<?> owner, String name, Class<?>... parameters) throws Exception {
    Method method = owner.getDeclaredMethod(name, parameters);
    method.setAccessible(true);
    return method;
  }

  public void collect(Object server, LanTerrain terrain) throws Exception {
    if (!(Boolean) running.invoke(server) || !terrain.hasHeadroom((Float) tickTime.invoke(server))) return;
    Object list = playerList.invoke(server);
    int distance = (Integer) view.invoke(list);
    List<?> online = (List<?>) players.invoke(list);
    if (combat.active(online)) return;
    for (Object player : online) {
      if ((Boolean) spectator.invoke(player)) continue;
      terrain.track(player, level.invoke(player), (Double) x.invoke(player), (Double) z.invoke(player), distance);
    }
  }

  public CompletableFuture<?> prepare(Object world, int chunkX, int chunkZ) throws Exception {
    Object cache = source.invoke(world);
    if (cache.getClass() != schedule.getDeclaringClass()) return null;
    Object limits = border.invoke(world);
    int firstX = chunkX * LanTerrain.CHUNK_WIDTH;
    int firstZ = chunkZ * LanTerrain.CHUNK_WIDTH;
    int lastOffset = LanTerrain.CHUNK_WIDTH - 1;
    if (!(Boolean) contains.invoke(limits, (double) firstX, (double) firstZ)
        || !(Boolean) contains.invoke(limits, (double) (firstX + lastOffset), (double) (firstZ + lastOffset))) return null;
    // No new ticket. The game can decline the request or reuse another player's pending generation.
    return (CompletableFuture<?>) schedule.invoke(cache, chunkX, chunkZ, noise, false);
  }
}
