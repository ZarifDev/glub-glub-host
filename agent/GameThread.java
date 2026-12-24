import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.Executor;

/** Leaves a task for the game's own thread, or its server's, each of which is the only one that may touch what it has. */
final class GameThread {
  private static final Queue<Runnable> waiting = new ConcurrentLinkedQueue<>();

  private GameThread() {}

  static void run(Object owner, Runnable task) throws Exception {
    if (owner instanceof Executor) ((Executor) owner).execute(task);
    else if (Game.hasMethod(owner, "addScheduledTask")) Game.call(owner, "addScheduledTask", task);
    else runAtNextTick(owner, task);
  }

  /** Before Minecraft 1.8 the server took no tasks. */
  private static void runAtNextTick(Object server, Runnable task) throws Exception {
    waiting.add(task);
    GameHooks.before(server.getClass(), "tickServer", (ticking, args) -> {
      for (Runnable next = waiting.poll(); next != null; next = waiting.poll()) next.run();
      return null;
    });
  }
}
