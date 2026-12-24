import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.function.Consumer;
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
    hushesEachBus();
    for (boolean isOlder : new boolean[] {false, true}) {
      ListenerList.isOlder = isOlder;
      hushesAndTells();
      worksWithoutGoodbye();
    }
  }

  /** As each event of the newest Forge has it: what it calls is put together once and kept until told otherwise. */
  public static class OwnBus {
    final List<Consumer<Object>> listeners = new ArrayList<>();
    private Consumer<Object> invoker;

    public Consumer<Object> getInvoker() {
      if (invoker == null) setInvoker((event) -> { for (Consumer<Object> listener : listeners) listener.accept(event); });
      return invoker;
    }

    private void setInvoker(Consumer<Object> chosen) { invoker = chosen; }
    public void setNoOpInvoker() { invoker = (event) -> {}; }
    public void invalidateInvoker() { invoker = null; }
    public void post(Object event) { getInvoker().accept(event); }
  }

  private static void hushesEachBus() throws Exception {
    List<String> heard = new ArrayList<>();
    OwnBus leaving = new OwnBus(), frame = new OwnBus();
    leaving.listeners.add((event) -> heard.add("left " + ((Leaving) event).player));
    frame.listeners.add((event) -> {
      heard.add("tripped");
      throw new IllegalStateException("No world on screen");
    });
    ModListeners mods = new OwnBusListeners(Leaving.class, leaving, Arrays.asList(frame));
    PrintStream errors = System.err;
    System.setErr(new PrintStream(new ByteArrayOutputStream()));
    mods.hush();
    leaving.post(new Leaving("Ana"));
    frame.post(new Frame());
    frame.post(new Frame());
    System.setErr(errors);
    assert heard.equals(Arrays.asList("tripped"));
    mods.hearAgain();
    mods.tellHostLeft();
    assert heard.equals(Arrays.asList("tripped", "left null"));
  }

  /** One version of the game has no way to say that the player left, and the world stays open all the same. */
  private static void worksWithoutGoodbye() throws Exception {
    List<String> heard = new ArrayList<>();
    EventBus bus = new EventBus();
    bus.listen(Frame.class, (event) -> heard.add("frame"));
    ModListeners mods = new BusListeners(bus, null, Arrays.asList(Frame.class));
    mods.hush();
    bus.post(new Frame());
    mods.hearAgain();
    mods.tellHostLeft();
    assert heard.equals(Arrays.asList("frame"));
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
    ModListeners mods = new BusListeners(bus, Leaving.class, Arrays.asList(Frame.class));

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
