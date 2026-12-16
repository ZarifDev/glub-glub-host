import java.util.concurrent.TimeUnit;

final class LanLoad {
  private static final long SAMPLE_INTERVAL = TimeUnit.SECONDS.toNanos(2);
  private static final long RECOVERY_INTERVAL = TimeUnit.SECONDS.toNanos(6);
  private static final long MAX_QUEUE_MS = 100;
  static final float TICK_BUDGET_MS = 50;
  private volatile long lastSample = System.nanoTime();
  private volatile boolean pending;
  private long lastPressure;
  private boolean recovering;

  boolean request(long now) {
    if (pending || now - lastSample < SAMPLE_INTERVAL) return false;
    pending = true;
    return true;
  }

  void sampled(long now) {
    lastSample = now;
    pending = false;
  }

  boolean underPressure(long now, long queuedMillis, float tickMillis) {
    if (queuedMillis >= MAX_QUEUE_MS || tickMillis >= TICK_BUDGET_MS) {
      lastPressure = now;
      recovering = true;
    } else if (now - lastPressure >= RECOVERY_INTERVAL) {
      recovering = false;
    }
    return recovering;
  }
}
