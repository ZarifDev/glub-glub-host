public class LanSimulationTest {
  private static final int MINIMUM = 4;
  private static final int CONFIGURED = 6;
  private static final int PLAYERS = 8;
  private static final float SLOW = 70;
  private static final float HEALTHY = 30;
  private static final float STABLE = 45;

  public static void main(String[] args) {
    LanLoad sampled = new LanLoad();
    sampled.observe(new long[]{10, 20, 30, 40});
    assert !sampled.collectingTicks();
    sampled.beginTicks(1, 60);
    sampled.collectTicks(4);
    assert "ticks\t0\t30\t40".equals(sampled.takeTicks());
    sampled.collectTicks(4);
    assert sampled.takeTicks() == null;
    sampled.collectTicks(5);
    assert "ticks\t0\t10".equals(sampled.takeTicks());
    sampled.collectTicks(11);
    assert "ticks\t3\t10\t20\t30".equals(sampled.takeTicks());
    LanLoad load = new LanLoad();
    assert !load.shouldPauseTerrain();
    long[] times = {java.util.concurrent.TimeUnit.MILLISECONDS.toNanos(350), 0};
    load.observe(times);
    assert load.recentPeakMillis() == 350;
    assert load.shouldPauseTerrain();
    times[0] = 0;
    assert !load.shouldPauseTerrain();
    assert load.recordCollection(800) == -1;
    assert !load.shouldPauseTerrain();
    assert load.recordCollection(960) == 160;
    assert load.shouldPauseTerrain();
    assert load.recordCollection(960) == 0;
    assert !load.shouldPauseTerrain();
    assert !LanCombat.recent(10, 0);
    assert LanCombat.recent(250, 220);
    assert !LanCombat.recent(250, 50);
    long now = System.nanoTime();
    long second = java.util.concurrent.TimeUnit.SECONDS.toNanos(1);
    assert LanCombat.inFlight(0);
    assert LanCombat.inFlight(second * 2);
    assert !LanCombat.inFlight(second * 3);
    load.sampled(now);
    assert load.request(now + 3 * second);
    assert load.stalledAt(now + 3 * second) == null;
    assert load.stalledAt(now + 4 * second).contains("LanSimulationTest.main");
    assert load.stalledAt(now + 5 * second) == null;
    load.sampled(now + 6 * second);
    assert load.stalledAt(now + 40 * second) == null;
    assert !load.underPressure(now, 0, HEALTHY);
    assert load.underPressure(now, 120, HEALTHY);
    assert load.underPressure(now + second, 0, HEALTHY);
    assert load.underPressure(now + second * 5, 0, SLOW);
    assert load.underPressure(now + second * 7, 0, HEALTHY);
    assert !load.underPressure(now + second * 12, 0, HEALTHY);
    LanSimulation emergency = new LanSimulation(MINIMUM, CONFIGURED);
    assert emergency.sample(100, 1) == CONFIGURED;
    assert emergency.sample(100, 2) == CONFIGURED;
    assert emergency.sample(HEALTHY, 2) == CONFIGURED;
    assert emergency.sample(100, PLAYERS) == CONFIGURED;
    assert emergency.sample(100, PLAYERS) == CONFIGURED;
    assert emergency.sample(100, PLAYERS) == CONFIGURED - 1;
    assert emergency.holdDistance() == CONFIGURED - 1;
    assert emergency.sample(SLOW, PLAYERS) == CONFIGURED - 1;
    LanSimulation simulation = new LanSimulation(MINIMUM, CONFIGURED);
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
    for (int cycle = 0; cycle < 20; cycle++) {
      assert simulation.holdDistance() == MINIMUM;
      assert simulation.sample(SLOW, 1) == MINIMUM;
    }
    for (int cycle = 0; cycle < 9; cycle++) assert simulation.sample(HEALTHY, PLAYERS) == MINIMUM;
    assert simulation.holdDistance() == MINIMUM;
    for (int cycle = 0; cycle < 9; cycle++) assert simulation.sample(HEALTHY, PLAYERS) == MINIMUM;
    assert simulation.sample(HEALTHY, PLAYERS) == MINIMUM + 1;
    for (int cycle = 0; cycle < 30; cycle++) simulation.sample(HEALTHY, PLAYERS);
    assert simulation.ownsDistance(CONFIGURED);
    assert !simulation.ownsDistance(MINIMUM);
    assert !simulation.ownsDistance(CONFIGURED);
  }
}
