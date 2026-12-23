import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Lets the host into their own world from the multiplayer list, as into any server. Whatever screen it is asked from,
 * every way into a server goes through the game's connecting screen, before anything is sent: there the ones that lead
 * to this very game open the world instead, or take the host back to it.
 */
final class LanDoor {
  private static final String CONNECTING = "net.minecraft.client.gui.screens.ConnectScreen";
  private static final Pattern ADDRESS = Pattern.compile("(localhost|\\d{1,3}(?:\\.\\d{1,3}){3})(?::(\\d{1,5}))?");
  private static final int DEFAULT_PORT = 25565;
  private static final String HOSTING = "Você está hospedando";
  private static final String STOP_FIRST = "Clique em Parar no Glub Glub Host antes.";

  private static boolean isListening;
  private static volatile int port = DEFAULT_PORT;
  /** The folder of the world this game may open, while nobody opened it. */
  private static volatile String offered;

  private LanDoor() {}

  /** On the game's thread, at its menus. */
  static void offer(Object minecraft, String folder, String worldName, int worldPort) throws Exception {
    port = worldPort;
    listen(minecraft);
    offered = folder;
    LanListing.open(worldPort, LanListing.describe(minecraft.getClass().getClassLoader(), worldName));
  }

  /** The world is opening, or is not this game's any more. */
  static void close() throws Exception {
    offered = null;
    LanListing.close();
  }

  /** Once per game. */
  static synchronized void listen(Object minecraft) throws Exception {
    if (isListening) return;
    LanStay.subscribe(minecraft.getClass().getClassLoader(), "net.minecraftforge.client.event.ScreenEvent$Opening", (event) -> {
      Object screen = GlubLanAgent.call(event, "getNewScreen");
      if (screen == null || GlubLanAgent.field(minecraft, "f_91073_") != null) return;
      if (isTaken(minecraft, screen)) GlubLanAgent.call(event, "setCanceled", true);
    });
    isListening = true;
  }

  /** Answers whether something else happens instead of the screen. */
  static boolean isTaken(Object minecraft, Object screen) throws Exception {
    if (!isConnecting(screen)) return LanStay.opens(screen.getClass().getName());
    boolean isAway = LanStay.isReturning() || LanStay.heldServer() != null;
    if (!isAway && offered == null) return false;
    boolean leadsHere = leadsHere(addressAsked(minecraft), port);
    if (!isAway && !leadsHere) return false;
    // It looks at this before reaching for any server.
    GlubLanAgent.setField(screen, "f_95685_", true);
    Object parent = GlubLanAgent.field(screen, "f_95686_");
    // Already on the way back.
    if (LanStay.isReturning()) return true;
    if (!isAway) openWorld(minecraft, parent);
    else if (leadsHere) LanStay.askReturn();
    else refuse(minecraft, parent);
    return true;
  }

  private static boolean isConnecting(Object screen) {
    for (Class<?> type = screen.getClass(); type != null; type = type.getSuperclass()) if (type.getName().equals(CONNECTING)) return true;
    return false;
  }

  /** The game writes it down for its reports right before showing the screen, which does not know it yet. */
  private static String addressAsked(Object minecraft) throws Exception {
    Object server = GlubLanAgent.field(GlubLanAgent.field(GlubLanAgent.call(minecraft, "m_239211_"), "f_238644_"), "f_238655_");
    return server != null && server.getClass().getName().endsWith("$ThirdParty") ? (String) GlubLanAgent.field(server, "f_238648_") : "";
  }

  /** Only what needs no lookup: a name of the internet never leads here, and asking for it would hold the game. */
  static boolean leadsHere(String address, int worldPort) throws Exception {
    Matcher parts = ADDRESS.matcher(address.trim().toLowerCase(Locale.ROOT));
    if (!parts.matches()) return false;
    int asked = parts.group(2) == null ? DEFAULT_PORT : Integer.parseInt(parts.group(2));
    if (asked != worldPort) return false;
    if (parts.group(1).equals("localhost")) return true;
    InetAddress place = InetAddress.getByName(parts.group(1));
    return place.isLoopbackAddress() || NetworkInterface.getByInetAddress(place) != null;
  }

  /**
   * The same as choosing it in the singleplayer list, and like there within the click itself: from the game's queue,
   * a mod that waits for something else in it while the world loads would wait forever.
   */
  private static void openWorld(Object minecraft, Object parent) throws Exception {
    String folder = offered;
    // Taken back in the meantime: the list is still there to try again.
    if (folder == null || !(Boolean) GlubLanAgent.call(GlubLanAgent.call(minecraft, "m_91392_"), "m_78255_", folder)) GlubLanAgent.call(minecraft, "m_91152_", parent);
    else GlubLanAgent.call(GlubLanAgent.call(minecraft, "m_231466_"), "m_233133_", parent, folder);
  }

  /** Another server would renumber the blocks of the whole game, the world's included. */
  private static void refuse(Object minecraft, Object parent) throws Exception {
    ClassLoader loader = minecraft.getClass().getClassLoader();
    GlubLanAgent.call(minecraft, "m_91152_", LanStay.construct(loader, "net.minecraft.client.gui.screens.DisconnectedScreen",
        parent, LanStay.message(loader, HOSTING), LanStay.message(loader, STOP_FIRST)));
  }
}
