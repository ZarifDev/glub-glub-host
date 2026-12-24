import java.lang.reflect.Array;
import java.lang.reflect.Constructor;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;

/** Forge's and NeoForge's: a bus that goes through a list of listeners for each kind of event. */
final class BusListeners implements ModListeners {
  /** Until Minecraft 1.7.10 the loader had a bus of its own, and it is there that these are told. */
  private static final String OLDEST_LOADER = "cpw.mods.fml.common.FMLCommonHandler";
  private static final String[] BUS_HOLDERS = {"net.minecraftforge.common.MinecraftForge", "net.neoforged.neoforge.common.NeoForge"};
  /** Minecraft 1.13 has none of them. */
  static final String[] LEAVING = {
    "net.minecraftforge.client.event.ClientPlayerNetworkEvent$LoggingOut", "net.minecraftforge.client.event.ClientPlayerNetworkEvent$LoggedOutEvent",
    "net.neoforged.neoforge.client.event.ClientPlayerNetworkEvent$LoggingOut",
    "net.minecraftforge.fml.common.network.FMLNetworkEvent$ClientDisconnectionFromServerEvent",
    "cpw.mods.fml.common.network.FMLNetworkEvent$ClientDisconnectionFromServerEvent"
  };
  /** The general ones first: having them heard again does the same to the ones below them. */
  static final String[] EVERY_FRAME = {
    "net.minecraftforge.event.TickEvent$ClientTickEvent", "net.minecraftforge.event.TickEvent$RenderTickEvent",
    "net.minecraftforge.event.TickEvent$ClientTickEvent$Pre", "net.minecraftforge.event.TickEvent$ClientTickEvent$Post",
    "net.minecraftforge.event.TickEvent$RenderTickEvent$Pre", "net.minecraftforge.event.TickEvent$RenderTickEvent$Post",
    "net.neoforged.neoforge.client.event.ClientTickEvent$Pre", "net.neoforged.neoforge.client.event.ClientTickEvent$Post",
    "net.neoforged.neoforge.client.event.RenderFrameEvent$Pre", "net.neoforged.neoforge.client.event.RenderFrameEvent$Post",
    "net.minecraftforge.fml.common.gameevent.TickEvent$ClientTickEvent", "net.minecraftforge.fml.common.gameevent.TickEvent$RenderTickEvent",
    "cpw.mods.fml.common.gameevent.TickEvent$ClientTickEvent", "cpw.mods.fml.common.gameevent.TickEvent$RenderTickEvent"
  };
  private static final String LISTS_HELPER = "net.minecraftforge.eventbus.api.EventListenerHelper";
  private static final String HANDING_LISTENER = "net.neoforged.bus.ConsumerEventHandler";

  private final Object bus;
  private final Class<?> leaving;
  private final List<Class<?>> everyFrame;

  /** Without a way to tell that the player left, `leaving` is null, and only the ones that run all the time are looked after. */
  BusListeners(Object bus, Class<?> leaving, List<Class<?>> everyFrame) {
    this.bus = bus;
    this.leaving = leaving;
    this.everyFrame = everyFrame;
  }

  private static Class<?> find(ClassLoader loader, String name) {
    try {
      return Class.forName(name, false, loader);
    } catch (ClassNotFoundException otherVersion) {
      return null;
    }
  }

  static List<Class<?>> findAll(ClassLoader loader, String[] names) {
    List<Class<?>> found = new ArrayList<>();
    for (String name : names) {
      Class<?> type = find(loader, name);
      if (type != null) found.add(type);
    }
    return found;
  }

  static boolean isThere(ClassLoader loader) {
    return !findAll(loader, BUS_HOLDERS).isEmpty();
  }

  static BusListeners of(ClassLoader loader) throws Exception {
    List<Class<?>> leaving = findAll(loader, LEAVING);
    return new BusListeners(busOf(loader), leaving.isEmpty() ? null : leaving.get(0), findAll(loader, EVERY_FRAME));
  }

  private static Object busOf(ClassLoader loader) throws Exception {
    Class<?> oldest = find(loader, OLDEST_LOADER);
    if (oldest != null) return Game.call(Game.call(oldest, "instance"), "bus");
    return findAll(loader, BUS_HOLDERS).get(0).getField("EVENT_BUS").get(null);
  }

  @Override public void hush() throws Exception {
    if (leaving != null) replaceListeners(leaving, emptyLike(listenersTo(leaving)));
    for (Class<?> event : everyFrame) {
      hearAgain(event);
      replaceListeners(event, guarded(listenersTo(event)));
    }
  }

  @Override public void hearAgain() throws Exception {
    if (leaving != null) hearAgain(leaving);
    for (Class<?> event : everyFrame) hearAgain(event);
  }

  @Override public void tellHostLeft() throws Exception {
    if (leaving != null) Game.call(bus, "post", withNobody(leaving));
  }

  /** The event with nobody to speak of. Forge adds an empty constructor to most, which is the one that never fails. */
  static Object withNobody(Class<?> event) throws Exception {
    Constructor<?> shortest = null;
    for (Constructor<?> maker : event.getDeclaredConstructors()) {
      if (shortest == null || maker.getParameterCount() < shortest.getParameterCount()) shortest = maker;
    }
    Game.open(event);
    shortest.setAccessible(true);
    return shortest.newInstance(new Object[shortest.getParameterCount()]);
  }

  /** The list the bus goes through, which it makes again from what is registered whenever asked to. */
  private Object listenersTo(Class<?> event) throws Exception {
    return Game.call(listOf(event), "getListeners");
  }

  /** Which list that is depends on the version: older ones keep it inside a reference. */
  @SuppressWarnings("unchecked")
  private void replaceListeners(Class<?> event, Object replacement) throws Exception {
    Object list = listOf(event);
    Object kept = Game.field(list, "listeners");
    if (kept instanceof AtomicReference) ((AtomicReference<Object>) kept).set(replacement);
    else Game.setField(list, "listeners", replacement);
  }

  private void hearAgain(Class<?> event) throws Exception {
    Object list = listOf(event);
    if (Game.hasMethod(list, "forceRebuild")) Game.call(list, "forceRebuild");
    else Game.setField(list, "rebuild", true);
  }

  private Object listOf(Class<?> event) throws Exception {
    // The bus itself has them, or a helper that tells the buses apart by number, or before Minecraft 1.13 each event.
    if (Game.hasMethod(bus, "getListenerList")) return Game.call(bus, "getListenerList", event);
    Class<?> helper = find(bus.getClass().getClassLoader(), LISTS_HELPER);
    Object lists = helper == null ? listsOfOld(event) : helper.getMethod("getListenerList", Class.class).invoke(null, event);
    return Game.call(lists, "getInstance", Game.field(bus, "busID"));
  }

  private static Object listsOfOld(Class<?> event) throws Exception {
    Constructor<?> maker = event.getDeclaredConstructor();
    maker.setAccessible(true);
    return Game.call(maker.newInstance(), "getListenerList");
  }

  private static Object emptyLike(Object listeners) {
    return Array.newInstance(listeners.getClass().getComponentType(), 0);
  }

  /** NeoForge takes no listener made by others, only its own kinds, one of which hands the event to whoever is given to it. */
  private static Object guardedClass(Class<?> type, Object listener) throws Exception {
    Class<?> handing = find(type.getClassLoader(), HANDING_LISTENER);
    Method hears = Game.findMethod(type, "invoke");
    if (handing == null || hears == null) return listener;
    Game.open(type);
    hears.setAccessible(true);
    Consumer<Object> hearer = (event) -> {
      try {
        hears.invoke(listener, event);
      } catch (ReflectiveOperationException error) {
        throw new IllegalStateException(error);
      }
    };
    return handing.getConstructor(Consumer.class).newInstance(ModListeners.guard(Consumer.class, hearer));
  }

  private static Object guarded(Object listeners) throws Exception {
    Class<?> type = listeners.getClass().getComponentType();
    Object result = Array.newInstance(type, Array.getLength(listeners));
    for (int index = 0; index < Array.getLength(listeners); index++) {
      Object listener = Array.get(listeners, index);
      // The bus puts its own marks of priority among the listeners, and knows them by their class.
      Array.set(result, index, listener instanceof Enum ? listener : type.isInterface() ? ModListeners.guard(type, listener) : guardedClass(type, listener));
    }
    return result;
  }
}
