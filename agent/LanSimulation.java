final class LanSimulation {
  private static final float RECOVERY_MS = 35;
  private static final int OVERLOAD_SAMPLES = 3;
  private static final int RECOVERY_SAMPLES = 10;
  private final int minimum;
  final int configured;
  private int distance;
  private int overloaded;
  private int recovered;
  private boolean overridden;

  LanSimulation(int minimum, int configured) {
    this.minimum = minimum;
    this.configured = configured;
    distance = configured;
  }

  boolean ownsDistance(int current) {
    if (distance != current) overridden = true;
    return !overridden;
  }

  int holdDistance() {
    overloaded = 0;
    recovered = 0;
    return distance;
  }

  int sample(float tickMillis, int players) {
    boolean shared = players > 1;
    overloaded = shared && tickMillis > LanLoad.TICK_BUDGET_MS ? overloaded + 1 : 0;
    recovered = tickMillis > 0 && tickMillis < RECOVERY_MS ? recovered + 1 : 0;
    if (overloaded >= OVERLOAD_SAMPLES) {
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
