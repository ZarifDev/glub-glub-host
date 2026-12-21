import java.lang.management.GarbageCollectorMXBean;
import java.lang.management.ManagementFactory;
import java.util.concurrent.TimeUnit;

final class LanLoad {
  final LanWorkers workers = new LanWorkers();
  private static final long SAMPLE_INTERVAL = TimeUnit.SECONDS.toNanos(2);
  private static final long RECOVERY_INTERVAL = TimeUnit.SECONDS.toNanos(6);
  private static final long MAX_QUEUE_MS = 100;
  static final float TICK_BUDGET_MS = 50;
  private static final float TERRAIN_PAUSE_MS = 2 * TICK_BUDGET_MS;
  private volatile long lastSample = System.nanoTime();
  private volatile boolean pending;
  private static final long TRACE_INTERVAL = TimeUnit.SECONDS.toNanos(30);
  private static final long STALL_INTERVAL = TimeUnit.MILLISECONDS.toNanos(250);
  private static final int TRACE_DEPTH = 24;
  private volatile Thread serverThread;
  private long requestedAt;
  private long tracedAt;
  private boolean hasTrace;
  private long lastPressure;
  private boolean recovering;
  private long[] tickTimes;
  private long tickDeadline;
  private int nextTick;
  private volatile String tickBatch;

  void beginTicks(int current, int seconds) {
    if (tickTimes == null || tickTimes.length < 2 || current < 0) return;
    tickDeadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(seconds);
    nextTick = current + 1;
    tickBatch = null;
  }

  boolean collectingTicks() {
    return tickDeadline != 0 && System.nanoTime() - tickDeadline < 0;
  }

  // The current slot may still be in progress. Never replay the overlapping part of the ring.
  void collectTicks(int current) {
    if (!collectingTicks() || current <= nextTick) return;
    int first = Math.max(nextTick, current - tickTimes.length + 1);
    StringBuilder batch = new StringBuilder("ticks").append('\t').append(first - nextTick);
    for (int tick = first; tick < current; tick++) batch.append('\t').append(tickTimes[tick % tickTimes.length]);
    nextTick = current;
    tickBatch = batch.toString();
  }

  String takeTicks() {
    String batch = tickBatch;
    tickBatch = null;
    return batch;
  }
  private long lastCollectionMillis = -1;
  private boolean collectionUnavailable;
  private volatile boolean recentCollection;

  // Sample on the agent thread. Collector time includes concurrent work, not just pauses.
  long collectionMillis() {
    if (collectionUnavailable) return -1;
    try {
      long total = 0;
      for (GarbageCollectorMXBean collector : ManagementFactory.getGarbageCollectorMXBeans()) {
        long millis = collector.getCollectionTime();
        if (millis < 0) {
          recentCollection = false;
          return -1;
        }
        total += millis;
      }
      return recordCollection(total);
    } catch (LinkageError | RuntimeException error) {
      collectionUnavailable = true;
      recentCollection = false;
      error.printStackTrace();
      return -1;
    }
  }

  long recordCollection(long total) {
    long elapsed = lastCollectionMillis < 0 ? -1 : total - lastCollectionMillis;
    lastCollectionMillis = total;
    recentCollection = elapsed >= TERRAIN_PAUSE_MS;
    return elapsed;
  }

  void observe(long[] tickTimes) {
    this.tickTimes = tickTimes;
  }

  long recentPeakMillis() {
    if (tickTimes == null) return -1;
    long peak = 0;
    for (long nanos : tickTimes) peak = Math.max(peak, nanos);
    return TimeUnit.NANOSECONDS.toMillis(peak);
  }

  boolean shouldPauseTerrain() {
    return shouldPauseTerrain(recentPeakMillis());
  }

  boolean shouldPauseTerrain(long peakMillis) {
    return recentCollection || hasTickSpike(peakMillis);
  }

  static boolean hasTickSpike(long peakMillis) {
    return peakMillis >= TERRAIN_PAUSE_MS;
  }

  boolean request(long now) {
    if (pending || now - lastSample < SAMPLE_INTERVAL) return false;
    requestedAt = now;
    pending = true;
    return true;
  }

  String stalledAt(long now) {
    Thread thread = serverThread;
    if (!pending || thread == null || now - requestedAt < STALL_INTERVAL) return null;
    if (hasTrace && now - tracedAt < TRACE_INTERVAL) return null;
    hasTrace = true;
    tracedAt = now;
    StackTraceElement[] frames = thread.getStackTrace();
    if (!pending || frames.length == 0) return null;
    StringBuilder trace = new StringBuilder();
    for (int index = 0; index < Math.min(TRACE_DEPTH, frames.length); index++) {
      if (index > 0) trace.append(" <- ");
      trace.append(frames[index].getClassName()).append('.').append(frames[index].getMethodName());
    }
    return trace.toString();
  }

  void sampled(long now) {
    serverThread = Thread.currentThread();
    finishSample(now);
  }

  void finishSample(long now) {
    lastSample = now;
    pending = false;
  }

  boolean underPressure(long now, long queuedMillis, float tickMillis) {
    if (queuedMillis >= MAX_QUEUE_MS || tickMillis >= TICK_BUDGET_MS || workers.saturated()) {
      lastPressure = now;
      recovering = true;
    } else if (now - lastPressure >= RECOVERY_INTERVAL) {
      recovering = false;
    }
    return recovering;
  }
}
