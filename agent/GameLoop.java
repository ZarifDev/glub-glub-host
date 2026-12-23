import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;

/**
 * Tells of the moments of the game's loop that no event covers. The game asks its recorder something at each of them,
 * so a recorder of ours stands in front of the game's own.
 */
final class GameLoop {
  private static final String BEFORE_FRAME = "m_142759_";
  /** Also asked at every frame, and then right before the game takes the server it will wait for. */
  private static final String BEFORE_LEAVING = "m_142763_";

  private static final String AFTER_FRAME = "m_142758_";

  interface Listener {
    void beforeFrame() throws Exception;
    void afterFrame() throws Exception;
    void beforeLeaving() throws Exception;
  }

  private GameLoop() {}

  /** On the game's thread. Once is enough for as long as the game runs. */
  static void listen(Object minecraft, Listener listener) throws Exception {
    Object recorder = GlubLanAgent.field(minecraft, "f_167846_");
    if (isOurs(recorder)) return;
    Class<?> type = GlubLanAgent.find(minecraft.getClass(), "f_167846_").getType();
    GlubLanAgent.open(type);
    GlubLanAgent.setField(minecraft, "f_167846_", Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type}, (proxy, method, args) -> {
      tell(listener, method.getName());
      try {
        method.setAccessible(true);
        return method.invoke(recorder, args);
      } catch (InvocationTargetException error) {
        throw error.getCause();
      }
    }));
  }

  /** One left by another version of the agent only tells that one. */
  private static boolean isOurs(Object recorder) {
    return Proxy.isProxyClass(recorder.getClass()) && Proxy.getInvocationHandler(recorder).getClass().getClassLoader() == GameLoop.class.getClassLoader();
  }

  private static void tell(Listener listener, String moment) {
    try {
      if (moment.equals(BEFORE_FRAME)) listener.beforeFrame();
      else if (moment.equals(AFTER_FRAME)) listener.afterFrame();
      else if (moment.equals(BEFORE_LEAVING)) listener.beforeLeaving();
    } catch (Exception error) {
      // The game goes on as it would without this.
      error.printStackTrace();
    }
  }
}
