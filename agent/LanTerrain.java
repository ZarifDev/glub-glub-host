import java.util.ArrayList;
import java.util.IdentityHashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

final class LanTerrain {
  static final int CHUNK_WIDTH = 16;
  private static final int MAX_REQUESTS = 4;
  private static final int MIN_PARALLELISM = 2;
  private static final float MAX_TICK_MS = 35;
  private static final double MIN_TRAVEL = 2;
  private static final double TELEPORT_DISTANCE = CHUNK_WIDTH * 4;

  interface Engine {
    void collect(Object server, LanTerrain terrain) throws Exception;
    CompletableFuture<?> prepare(Object world, int x, int z) throws Exception;
  }

  private static final class Position {
    final Object world;
    final double x, z;

    Position(Object world, double x, double z) {
      this.world = world;
      this.x = x;
      this.z = z;
    }
  }

  private static final class Target {
    final Object world;
    final int x, z;
    CompletableFuture<?> pending;

    Target(Object world, int x, int z) {
      this.world = world;
      this.x = x;
      this.z = z;
    }

    boolean matches(Target other) {
      return world == other.world && x == other.x && z == other.z;
    }
  }

  private final Engine engine;
  private final int view;
  private final int limit;
  private final List<Target> pending = new ArrayList<>();
  private final List<Target> candidates = new ArrayList<>();
  private Map<Object, Position> previous = new IdentityHashMap<>();
  private Map<Object, Position> current = new IdentityHashMap<>();
  private int first;
  private volatile boolean sampling;

  static int capacity(int processors) {
    int spare = processors - LanWorkers.RESERVED_PROCESSORS;
    return spare < MIN_PARALLELISM ? 0 : Math.min(MAX_REQUESTS, spare);
  }

  LanTerrain(Engine engine, int view, int limit) {
    this.engine = engine;
    this.view = view;
    this.limit = limit;
  }

  boolean requestSample() {
    if (sampling) return false;
    sampling = true;
    return true;
  }

  boolean hasHeadroom(float tickMillis) {
    return tickMillis > 0 && tickMillis < MAX_TICK_MS;
  }

  void track(Object player, Object world, double x, double z, int serverView) {
    Position last = previous.get(player);
    if (last == null || last.world != world) {
      current.put(player, new Position(world, x, z));
      return;
    }
    double dx = x - last.x, dz = z - last.z;
    double travel = Math.hypot(dx, dz);
    // A walking player moves less than the threshold between consecutive samples.
    if (travel < MIN_TRAVEL) {
      current.put(player, last);
      return;
    }
    current.put(player, new Position(world, x, z));
    if (!Double.isFinite(travel) || travel >= TELEPORT_DISTANCE) return;
    int cx = chunk(x), cz = chunk(z);
    if (cx == chunk(last.x) && cz == chunk(last.z)) return;
    int radius = Math.min(view, serverView);
    if (radius <= 0) return;
    Target target = new Target(world, cx + (int) (radius * dx / travel), cz + (int) (radius * dz / travel));
    for (Target other : pending) if (target.matches(other)) return;
    for (Target other : candidates) if (target.matches(other)) return;
    candidates.add(target);
  }

  private static int chunk(double coordinate) {
    return (int) Math.floor(coordinate / CHUNK_WIDTH);
  }

  // Only the server thread samples positions and submits requests. Minecraft owns the worker pool.
  void sample(Object server, boolean paused, int available) throws Exception {
    int allowed = Math.min(limit, available);
    for (Iterator<Target> jobs = pending.iterator(); jobs.hasNext();) {
      CompletableFuture<?> job = jobs.next().pending;
      if (!job.isDone()) continue;
      job.getNow(null);
      jobs.remove();
    }
    candidates.clear();
    current.clear();
    if (!paused && pending.size() < allowed) engine.collect(server, this);
    Map<Object, Position> reusable = previous;
    previous = current;
    current = reusable;
    int budget = Math.min(candidates.size(), Math.max(0, allowed - pending.size()));
    for (int index = 0; index < budget; index++) {
      Target target = candidates.get((first + index) % candidates.size());
      target.pending = engine.prepare(target.world, target.x, target.z);
      if (target.pending != null) pending.add(target);
    }
    if (!candidates.isEmpty()) first = (first + budget) % candidates.size();
    sampling = false;
  }
}
