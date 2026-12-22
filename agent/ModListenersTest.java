import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import net.minecraftforge.eventbus.EventBus;

/** Mods that forget things, or trip, when the host leaves a world that goes on. */
public class ModListenersTest {
  public static class Leaving {
    final Object player;
    public Leaving(Object player) { this.player = player; }
  }

  public static class Frame {}

  public static void main(String[] args) throws Exception {
    List<String> heard = new ArrayList<>();
    EventBus bus = new EventBus();
    bus.listen(Leaving.class, (event) -> heard.add("left " + ((Leaving) event).player));
    bus.listen(Frame.class, (event) -> {
      heard.add("tripped");
      throw new IllegalStateException("No world on screen");
    });
    bus.listen(Frame.class, (event) -> heard.add("frame"));
    ModListeners mods = new ModListeners(bus, Leaving.class, Frame.class);

    mods.hush();
    bus.post(new Leaving("Ana"));
    assert heard.isEmpty();
    PrintStream errors = System.err;
    System.setErr(new PrintStream(new ByteArrayOutputStream()));
    bus.post(new Frame());
    bus.post(new Frame());
    System.setErr(errors);
    assert heard.equals(Arrays.asList("tripped", "frame", "frame")) : "One that fails is left out, and only that one";

    mods.hearAgain();
    mods.tellHostLeft();
    assert heard.get(heard.size() - 1).equals("left null");
    try {
      bus.post(new Frame());
      assert false : "With the host in the world, the game deals with it as always";
    } catch (IllegalStateException asAlways) {
      assert heard.get(heard.size() - 1).equals("tripped");
    }
  }
}
