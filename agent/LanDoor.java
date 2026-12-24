import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Locale;

/**
 * Lets the host into their own world from the multiplayer list, as into any server. Whatever screen it is asked from,
 * every way into a server goes through the game's connecting screen, before anything is sent: there the ones that lead
 * to this very game open the world instead, or take the host back to it.
 */
final class LanDoor {
  private static final int DEFAULT_PORT = 25565;
  private static final String THIS_PC = "localhost";
  private static final String NUMBERS = "\\d{1,3}(?:\\.\\d{1,3}){3}";
  private static final String HOSTING = "Você está hospedando";
  private static final String STOP_FIRST = "Clique em Parar no Glub Glub Host antes.";

  private static boolean isListening;
  private static volatile int port = DEFAULT_PORT;
  /** The folder of the world this game may open, while nobody opened it. */
  private static volatile String offered;
  private static volatile String offeredName;
  /** One that gave its place to the world, and that some versions only try to show afterwards. */
  private static Object replaced;

  private LanDoor() {}

  /** On the game's thread, at its menus. */
  static void offer(Object minecraft, String folder, String worldName, int worldPort, int playerLimit) throws Exception {
    port = worldPort;
    listen(minecraft);
    offeredName = worldName;
    offered = folder;
    LanListing.open(worldPort, worldName, playerLimit);
  }

  /** The world is opening, or is not this game's any more. */
  static void close() throws Exception {
    offered = null;
    LanListing.close();
  }

  /** Once per game. */
  static synchronized void listen(Object minecraft) throws Exception {
    if (isListening) return;
    GameHooks.before(GameScreens.keeper(minecraft).getClass(), "setScreen", (keeper, args) -> args[0] != null && isTaken(minecraft, args[0]) ? Boolean.TRUE : null);
    GameHooks.before(Game.load(minecraft.getClass().getClassLoader(), "ConnectScreen"), "connect", (screen, args) -> {
      if (!isLedElsewhere(minecraft, screen, hostIn(args), portIn(args))) return null;
      replaced = screen;
      return Boolean.TRUE;
    });
    isListening = true;
  }

  /** Answers whether something else happens instead of the screen. */
  static boolean isTaken(Object minecraft, Object screen) throws Exception {
    if (screen == replaced) {
      replaced = null;
      return true;
    }
    return Game.field(minecraft, "level") == null && LanStay.opens(screen.getClass());
  }

  /** Whole in later versions, and apart in the ones before. */
  private static String hostIn(Object[] args) throws Exception {
    for (Object arg : args) {
      if (arg instanceof String) return (String) arg;
      if (arg != null && GameNames.isType(arg.getClass(), "ServerAddress")) return (String) Game.call(arg, "getHost");
    }
    return "";
  }

  private static int portIn(Object[] args) throws Exception {
    for (Object arg : args) {
      if (arg instanceof Integer) return (Integer) arg;
      if (arg != null && GameNames.isType(arg.getClass(), "ServerAddress")) return (Integer) Game.call(arg, "getPort");
    }
    return DEFAULT_PORT;
  }

  /** Answers whether the game must not go after that server. */
  static boolean isLedElsewhere(Object minecraft, Object screen, String host, int asked) throws Exception {
    boolean isAway = LanStay.isReturning() || LanStay.heldServer() != null;
    if (!isAway && offered == null) return false;
    boolean leadsHere = asked == port && isThisPc(host);
    if (!isAway && !leadsHere) return false;
    // Already on the way back.
    if (LanStay.isReturning()) return true;
    Object parent = Game.field(screen, "parent");
    if (!isAway) openWorld(minecraft, parent);
    else if (leadsHere) LanStay.askReturn();
    else GameScreens.show(minecraft, GameScreens.refusal(minecraft, parent, HOSTING, STOP_FIRST));
    return true;
  }

  /** Only what needs no lookup: a name of the internet never leads here, and asking for it would hold the game. */
  static boolean isThisPc(String host) throws Exception {
    String address = host.trim().toLowerCase(Locale.ROOT);
    if (address.equals(THIS_PC)) return true;
    if (!address.matches(NUMBERS)) return false;
    InetAddress place = InetAddress.getByName(address);
    return place.isLoopbackAddress() || NetworkInterface.getByInetAddress(place) != null;
  }

  /**
   * The same as choosing it in the singleplayer list, and like there within the click itself: from the game's queue,
   * a mod that waits for something else in it while the world loads would wait forever.
   */
  private static void openWorld(Object minecraft, Object parent) throws Exception {
    String folder = offered;
    // Taken back in the meantime: the list is still there to try again.
    if (folder == null || !(Boolean) Game.call(Game.call(minecraft, "getLevelSource"), "levelExists", folder)) {
      GameScreens.show(minecraft, parent);
      return;
    }
    Runnable onCancel = () -> {
      try {
        GameScreens.show(minecraft, parent);
      } catch (Exception error) {
        throw new IllegalStateException(error);
      }
    };
    boolean hasFlows = Game.hasMethod(minecraft, "createWorldOpenFlows");
    if (hasFlows) Game.callWith(Game.call(minecraft, "createWorldOpenFlows"), "openWorld", folder, parent, onCancel);
    else Game.callWith(minecraft, "openWorld", folder, offeredName);
  }
}
