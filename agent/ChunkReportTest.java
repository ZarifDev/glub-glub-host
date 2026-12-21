import jdk.jfr.Event;
import jdk.jfr.Name;
import jdk.jfr.Timespan;

public class ChunkReportTest {
  @Name("minecraft.ChunkGeneration")
  static class Stage extends Event {
    @Name("status") String targetStatus;
    String level;
    int chunkPosX;
    int chunkPosZ;
  }

  @Name("minecraft.ServerTickTime")
  static class Tick extends Event {
    @Timespan long averageTickDuration = 12_000_000;
  }

  private static void emit(String level, String status, int x, int z) {
    Stage stage = new Stage();
    stage.level = level;
    stage.targetStatus = status;
    stage.chunkPosX = x;
    stage.chunkPosZ = z;
    stage.commit();
  }

  public static void main(String[] args) throws Exception {
    Class.forName(Stage.class.getName());
    Class.forName(Tick.class.getName());
    Thread.currentThread().setName("Server thread");
    System.out.println("ready");
    while (System.in.read() != -1) {
      emit("test", "noise", -1, 2);
      emit("test", "surface", -1, 2);
      emit("test", "full", -1, 2);
      emit("test", "minecraft:full", -1, 2);
      emit("test", "full", -1, 3);
      emit("test", "full", 1, 2);
      emit("other", "full", -1, 2);
      new Tick().commit();
      Object lock = new Object();
      synchronized (lock) { lock.wait(100); }
    }
  }
}
