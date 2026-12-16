public class LanSimulationTest {
  private static final int MINIMUM = 4;
  private static final int CONFIGURED = 6;
  private static final int PLAYERS = 8;
  private static final float SLOW = 70;
  private static final float HEALTHY = 30;
  private static final float STABLE = 45;

  public static void main(String[] args) {
    LanLoad load = new LanLoad();
    long now = System.nanoTime();
    long second = java.util.concurrent.TimeUnit.SECONDS.toNanos(1);
    assert !load.underPressure(now, 0, HEALTHY);
    assert load.underPressure(now, 120, HEALTHY);
    assert load.underPressure(now + second, 0, HEALTHY);
    assert load.underPressure(now + second * 5, 0, SLOW);
    assert load.underPressure(now + second * 7, 0, HEALTHY);
    assert !load.underPressure(now + second * 12, 0, HEALTHY);
    LanSimulation emergency = new LanSimulation(MINIMUM, CONFIGURED);
    assert emergency.sample(100, 1) == CONFIGURED;
    assert emergency.sample(100, 2) == MINIMUM;
    assert emergency.sample(HEALTHY, 2) == MINIMUM;
    LanSimulation simulation = new LanSimulation(MINIMUM, CONFIGURED);
    assert !simulation.requestSample();
    for (int cycle = 0; cycle < 20; cycle++) {
      assert simulation.sample(SLOW, 1) == CONFIGURED;
      assert simulation.sample(SLOW, PLAYERS) == CONFIGURED;
      assert simulation.sample(STABLE, PLAYERS) == CONFIGURED;
    }
    assert simulation.sample(SLOW, PLAYERS) == CONFIGURED;
    assert simulation.sample(SLOW, PLAYERS) == CONFIGURED;
    assert simulation.sample(SLOW, PLAYERS) == CONFIGURED - 1;
    for (int cycle = 0; cycle < 30; cycle++) simulation.sample(SLOW, PLAYERS);
    assert simulation.ownsDistance(MINIMUM);
    for (int cycle = 0; cycle < 9; cycle++) assert simulation.sample(HEALTHY, PLAYERS) == MINIMUM;
    assert simulation.sample(HEALTHY, PLAYERS) == MINIMUM + 1;
    for (int cycle = 0; cycle < 30; cycle++) simulation.sample(HEALTHY, PLAYERS);
    assert simulation.ownsDistance(CONFIGURED);
    assert !simulation.ownsDistance(MINIMUM);
    assert !simulation.ownsDistance(CONFIGURED);
  }
}
