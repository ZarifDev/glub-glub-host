import java.lang.management.ManagementFactory;
import java.util.concurrent.ForkJoinPool;
import java.util.concurrent.ThreadPoolExecutor;

/** Observe the game's executor without changing its size, priorities or ownership. */
final class LanWorkers {
  private static final double SATURATED = 0.90;
  private static final double BUSY = 0.75;
  private static final int UNKNOWN = -1;
  private Object executor;
  private boolean unavailable;
  private volatile double utilization = UNKNOWN;

  void observe(Object executor) {
    this.executor = executor;
  }

  void sampleCpu() {
    if (unavailable) return;
    try {
      java.lang.management.OperatingSystemMXBean system = ManagementFactory.getOperatingSystemMXBean();
      if (system instanceof com.sun.management.OperatingSystemMXBean) {
        utilization = ((com.sun.management.OperatingSystemMXBean) system).getSystemCpuLoad();
      }
    } catch (LinkageError | RuntimeException error) {
      unavailable = true;
      utilization = UNKNOWN;
      error.printStackTrace();
    }
  }

  private int processors() {
    return Runtime.getRuntime().availableProcessors();
  }

  private int parallelism() {
    if (executor instanceof ForkJoinPool) return ((ForkJoinPool) executor).getParallelism();
    if (executor instanceof ThreadPoolExecutor) {
      ThreadPoolExecutor pool = (ThreadPoolExecutor) executor;
      if (pool.getMaximumPoolSize() == pool.getCorePoolSize()) return pool.getCorePoolSize();
    }
    return UNKNOWN;
  }

  private int active() {
    if (executor instanceof ForkJoinPool) return ((ForkJoinPool) executor).getActiveThreadCount();
    if (executor instanceof ThreadPoolExecutor) return ((ThreadPoolExecutor) executor).getActiveCount();
    return UNKNOWN;
  }

  static int budget(int processors, int parallelism, int active, double utilization) {
    if (utilization >= SATURATED) return 0;
    int free = processors - Math.max(0, active);
    int limit = Math.min(LanTerrain.capacity(processors), Math.max(0, free - RESERVED_PROCESSORS));
    if (parallelism >= 0) limit = Math.min(limit, Math.max(0, parallelism - active - 1));
    return utilization >= BUSY ? Math.min(limit, 1) : limit;
  }

  static final int RESERVED_PROCESSORS = 2;

  int terrainBudget() {
    return budget(processors(), parallelism(), active(), utilization);
  }

  boolean saturated() {
    return utilization >= SATURATED;
  }

  String report() {
    return processors() + "\t" + parallelism() + "\t" + active() + "\t" + (utilization < 0 ? UNKNOWN : Math.round(utilization * 100));
  }
}
