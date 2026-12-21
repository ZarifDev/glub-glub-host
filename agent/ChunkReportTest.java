import jdk.jfr.Event;
import jdk.jfr.Name;
import jdk.jfr.Timespan;

public class ChunkReportTest {
  @Name("minecraft.ChunkGeneration")
  static class Stage extends Event {
    @Name("status") String targetStatus;
    String level = "test";
  }

  @Name("minecraft.ServerTickTime")
  static class Tick extends Event {
    @Timespan long averageTickDuration = 12_000_000;
  }

  public static void main(String[] args) throws Exception {
    Class.forName(Stage.class.getName());
    Class.forName(Tick.class.getName());
    System.out.println("ready");
    while (System.in.read() != -1) {
      for (String name : new String[] {"noise", "surface"}) {
        Stage stage = new Stage();
        stage.targetStatus = name;
        stage.commit();
      }
      new Tick().commit();
    }
  }
}
