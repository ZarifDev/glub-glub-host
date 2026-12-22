import java.lang.reflect.Array;
import java.lang.reflect.Constructor;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.util.concurrent.atomic.AtomicReference;

/**
 * What the mods are told while the host is out of a world that goes on. Hearing that the player left, a mod forgets
 * what it keeps for player and server alike, because until now the world always ended with them. So they only hear it
 * once the world is over; a host who comes back finds the same world, and nothing to be told.
 */
final class ModListeners {
  private final Object bus;
  private final Class<?> leaving;
  private final Class<?>[] everyFrame;

  ModListeners(Object bus, Class<?> leaving, Class<?>... everyFrame) {
    this.bus = bus;
    this.leaving = leaving;
    this.everyFrame = everyFrame;
  }

  void hush() throws Exception {
    listenersTo(leaving).set(emptyLike(listenersTo(leaving).get()));
    for (Class<?> event : everyFrame) {
      hearAgain(event);
      AtomicReference<Object> listeners = listenersTo(event);
      listeners.set(guarded(listeners.get()));
    }
  }

  void hearAgain() throws Exception {
    hearAgain(leaving);
    for (Class<?> event : everyFrame) hearAgain(event);
  }

  /** As the game tells it when there is no player any more. */
  void tellHostLeft() throws Exception {
    Constructor<?> event = leaving.getConstructors()[0];
    GlubLanAgent.call(bus, "post", event.newInstance(new Object[event.getParameterCount()]));
  }

  /** The list Forge goes through, which it makes again from what is registered whenever asked to. */
  @SuppressWarnings("unchecked")
  private AtomicReference<Object> listenersTo(Class<?> event) throws Exception {
    Object list = listOf(event);
    GlubLanAgent.call(list, "getListeners");
    return (AtomicReference<Object>) GlubLanAgent.field(list, "listeners");
  }

  private void hearAgain(Class<?> event) throws Exception {
    GlubLanAgent.call(listOf(event), "forceRebuild");
  }

  private Object listOf(Class<?> event) throws Exception {
    Class<?> helper = Class.forName("net.minecraftforge.eventbus.api.EventListenerHelper", false, bus.getClass().getClassLoader());
    return GlubLanAgent.call(helper.getMethod("getListenerList", Class.class).invoke(null, event), "getInstance", GlubLanAgent.field(bus, "busID"));
  }

  private static Object emptyLike(Object listeners) {
    return Array.newInstance(listeners.getClass().getComponentType(), 0);
  }

  /** A mod still on, with no world on screen, may fail: it is left out until the host is back, and the game goes on. */
  private static Object guarded(Object listeners) {
    Class<?> type = listeners.getClass().getComponentType();
    Object result = Array.newInstance(type, Array.getLength(listeners));
    for (int index = 0; index < Array.getLength(listeners); index++) {
      Object listener = Array.get(listeners, index);
      // Forge puts its own marks of priority among the listeners, and knows them by their class.
      Array.set(result, index, listener instanceof Enum ? listener : guard(type, listener));
    }
    return result;
  }

  private static Object guard(Class<?> type, Object listener) {
    boolean[] hasFailed = new boolean[1];
    return Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type}, (proxy, method, args) -> {
      if (hasFailed[0] && method.getReturnType() == void.class) return null;
      try {
        return method.invoke(listener, args);
      } catch (InvocationTargetException error) {
        if (method.getReturnType() != void.class) throw error.getCause();
        hasFailed[0] = true;
        error.getCause().printStackTrace();
        return null;
      }
    });
  }
}
