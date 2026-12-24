import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

/** Forge's since Minecraft 1.21.6: no bus for all, but one in each kind of event. */
final class OwnBusListeners implements ModListeners {
  private static final String BUS = "BUS";

  private final Class<?> leaving;
  private final Object leavingBus;
  private final List<Object> everyFrame;

  OwnBusListeners(Class<?> leaving, Object leavingBus, List<Object> everyFrame) {
    this.leaving = leaving;
    this.leavingBus = leavingBus;
    this.everyFrame = everyFrame;
  }

  static boolean isThere(ClassLoader loader) {
    List<Class<?>> leaving = BusListeners.findAll(loader, BusListeners.LEAVING);
    return !leaving.isEmpty() && busField(leaving.get(0)) != null;
  }

  static OwnBusListeners of(ClassLoader loader) throws Exception {
    Class<?> leaving = BusListeners.findAll(loader, BusListeners.LEAVING).get(0);
    List<Object> everyFrame = new ArrayList<>();
    // Some only stand for the ones below them.
    for (Class<?> event : BusListeners.findAll(loader, BusListeners.EVERY_FRAME)) if (busField(event) != null) everyFrame.add(busField(event).get(null));
    return new OwnBusListeners(leaving, busField(leaving).get(null), everyFrame);
  }

  private static Field busField(Class<?> event) {
    try {
      return event.getDeclaredField(BUS);
    } catch (NoSuchFieldException shared) {
      return null;
    }
  }

  @SuppressWarnings("unchecked")
  @Override public void hush() throws Exception {
    hearAgain();
    // Asked for first: a bus nobody used yet would take no notice of being told to hear again.
    Game.call(leavingBus, "getInvoker");
    Game.call(leavingBus, "setNoOpInvoker");
    for (Object bus : everyFrame) Game.call(bus, "setInvoker", (Consumer<Object>) ModListeners.guard(Consumer.class, Game.call(bus, "getInvoker")));
  }

  @Override public void hearAgain() throws Exception {
    Game.call(leavingBus, "invalidateInvoker");
    for (Object bus : everyFrame) Game.call(bus, "invalidateInvoker");
  }

  @Override public void tellHostLeft() throws Exception {
    Game.call(leavingBus, "post", BusListeners.withNobody(leaving));
  }
}
