import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;

/**
 * What the mods are told while the host is out of a world that goes on. Hearing that the player left, a mod forgets
 * what it keeps for player and server alike, because until now the world always ended with them. So they only hear it
 * once the world is over; a host who comes back finds the same world, and nothing to be told.
 */
interface ModListeners {
  void hush() throws Exception;

  void hearAgain() throws Exception;

  /** As the game tells it when there is no player any more. */
  void tellHostLeft() throws Exception;

  /** A game with no mods has nobody to tell. */
  ModListeners NONE = new ModListeners() {
    @Override public void hush() {}
    @Override public void hearAgain() {}
    @Override public void tellHostLeft() {}
  };

  /** Each loader has its own way to tell its mods, whichever of them this game has. */
  static ModListeners of(ClassLoader loader) throws Exception {
    if (OwnBusListeners.isThere(loader)) return OwnBusListeners.of(loader);
    if (BusListeners.isThere(loader)) return BusListeners.of(loader);
    if (EventListeners.isThere(loader)) return new EventListeners(loader);
    return NONE;
  }

  /** A mod still on, with no world on screen, may fail: it is left out until the host is back, and the game goes on. */
  static Object guard(Class<?> type, Object listener) {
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
