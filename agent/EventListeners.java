import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.Proxy;
import java.util.IdentityHashMap;
import java.util.Map;

/** Fabric's and Quilt's: each event is an object that hands out one listener standing for them all. */
final class EventListeners implements ModListeners {
  private static final String LEAVING = "net.fabricmc.fabric.api.client.networking.v1.ClientPlayConnectionEvents";
  private static final String TICKS = "net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents";
  private static final String KEPT = "invoker";

  private final Object leaving;
  private final Object[] everyFrame;
  private final Map<Object, Object> heard = new IdentityHashMap<>();

  EventListeners(ClassLoader loader) throws Exception {
    leaving = event(loader, LEAVING, "DISCONNECT");
    everyFrame = isThere(loader, TICKS) ? new Object[] {event(loader, TICKS, "START_CLIENT_TICK"), event(loader, TICKS, "END_CLIENT_TICK")} : new Object[0];
  }

  static boolean isThere(ClassLoader loader) {
    return isThere(loader, LEAVING);
  }

  private static boolean isThere(ClassLoader loader, String name) {
    try {
      Class.forName(name, false, loader);
      return true;
    } catch (ClassNotFoundException without) {
      return false;
    }
  }

  private static Object event(ClassLoader loader, String owner, String name) throws Exception {
    return Class.forName(owner, true, loader).getField(name).get(null);
  }

  @Override public void hush() throws Exception {
    hearAgain();
    replace(leaving, silence(contractOf(leaving)));
    for (Object event : everyFrame) replace(event, ModListeners.guard(contractOf(event), Game.field(event, KEPT)));
  }

  private void replace(Object event, Object listener) throws Exception {
    heard.put(event, Game.field(event, KEPT));
    Game.setField(event, KEPT, listener);
  }

  @Override public void hearAgain() throws Exception {
    for (Map.Entry<Object, Object> event : heard.entrySet()) Game.setField(event.getKey(), KEPT, event.getValue());
    heard.clear();
  }

  @Override public void tellHostLeft() throws Exception {
    Object everyone = Game.field(leaving, KEPT);
    Method told = methodOf(contractOf(leaving));
    told.setAccessible(true);
    // Nobody is left to say who it was.
    told.invoke(everyone, new Object[told.getParameterCount()]);
  }

  private static Class<?> contractOf(Object event) throws Exception {
    for (Class<?> contract : Game.field(event, KEPT).getClass().getInterfaces()) if (methodOf(contract) != null) return contract;
    throw new NoSuchMethodException(event.getClass().getName());
  }

  private static Method methodOf(Class<?> contract) {
    for (Method method : contract.getMethods()) if (Modifier.isAbstract(method.getModifiers())) return method;
    return null;
  }

  private static Object silence(Class<?> contract) {
    return Proxy.newProxyInstance(contract.getClassLoader(), new Class<?>[] {contract}, (proxy, method, args) -> null);
  }
}
