import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import net.minecraftforge.eventbus.EventBus;
import net.minecraftforge.eventbus.ListenerList;

/** Mods that forget things, or trip, when the host leaves a world that goes on. */
public class ModListenersTest {
  public static class Leaving {
    final Object player;
    public Leaving(Object player) { this.player = player; }
  }

  public static class Frame {}

  public static void main(String[] args) throws Exception {
    for (boolean isOlder : new boolean[] {false, true}) {
      ListenerList.isOlder = isOlder;
      hushesAndTells();
      holdsBack();
    }
  }

  private static void holdsBack() throws Exception {
    int[] heard = new int[1];
    boolean[] isAllowed = new boolean[1];
    EventBus bus = new EventBus();
    bus.listen(Leaving.class, (event) -> heard[0]++);
    new ModListeners(bus, Frame.class).holdBack(Leaving.class, () -> isAllowed[0]);
    bus.post(new Leaving("Ana"));
    assert heard[0] == 0;
    isAllowed[0] = true;
    bus.post(new Leaving("Ana"));
    assert heard[0] == 1;
  }

  private static void hushesAndTells() throws Exception {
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
