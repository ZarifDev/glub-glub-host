import java.util.concurrent.TimeUnit;

final class LanSimulation {
  private static final long SAMPLE_INTERVAL = TimeUnit.SECONDS.toNanos(2);
  private static final float CRITICAL_TICK_MS = 2 * LanLoad.TICK_BUDGET_MS;
  private static final float RECOVERY_MS = 35;
  private static final int OVERLOAD_SAMPLES = 3;
  private static final int RECOVERY_SAMPLES = 10;
  private final int minimum;
  final int configured;
  private int distance;
  private int overloaded;
  private int recovered;
  private boolean overridden;
  private volatile long lastSample = System.nanoTime();
  private volatile boolean pending;

  LanSimulation(int minimum, int configured) {
    this.minimum = minimum;
    this.configured = configured;
    distance = configured;
  }

  boolean requestSample() {
    if (pending || System.nanoTime() - lastSample < SAMPLE_INTERVAL) return false;
    pending = true;
    return true;
  }

  void sampled() {
    lastSample = System.nanoTime();
    pending = false;
  }

  boolean ownsDistance(int current) {
    if (distance != current) overridden = true;
    return !overridden;
  }

  int sample(float tickMillis, int players) {
    boolean shared = players > 1;
    overloaded = shared && tickMillis > LanLoad.TICK_BUDGET_MS ? overloaded + 1 : 0;
    recovered = !shared || tickMillis < RECOVERY_MS ? recovered + 1 : 0;
    if (shared && tickMillis >= CRITICAL_TICK_MS) {
      distance = minimum;
      overloaded = 0;
    } else if (overloaded >= OVERLOAD_SAMPLES) {
      distance = Math.max(minimum, distance - 1);
      overloaded = 0;
    }
    if (recovered >= RECOVERY_SAMPLES) {
      distance = Math.min(configured, distance + 1);
      recovered = 0;
    }
    return distance;
  }
}
