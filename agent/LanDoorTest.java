import java.net.InetAddress;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.gui.screens.ConnectScreen;
import net.minecraft.client.gui.screens.DisconnectedScreen;
import net.minecraft.client.multiplayer.chat.report.ReportEnvironment;

/** Clicking a server in the multiplayer list, with the group's world in this game or not. */
public class LanDoorTest {
  private static final int PORT = 25565;
  private static final String LIST = "multiplayer list";
  private static final String FOLDER = "Amigos";

  /** A mod's own version of the connecting screen. */
  private static class OtherConnectScreen extends ConnectScreen {
    OtherConnectScreen() { super(LIST); }
  }

  private static class Reports {
    final ReportEnvironment f_238644_;
    Reports(Object server) { f_238644_ = new ReportEnvironment(server); }
  }

  private static class Worlds {
    final List<String> opened = new ArrayList<>();
    void m_233133_(Object parent, String folder) { opened.add(parent + " " + folder); }
    boolean m_78255_(String folder) { return folder.equals(FOLDER); }
  }

  private static class Server {
    boolean m_129782_() { return false; }
  }

  private static class Game {
    final Worlds worlds = new Worlds();
    Reports reports;
    Object screen;
    Object m_239211_() { return reports; }
    Object m_231466_() { return worlds; }
    Object m_91392_() { return worlds; }
    void m_91152_(Object next) { screen = next; }

    /** Answers whether the game goes on to the server. */
    boolean connects(ConnectScreen connecting, Object server) throws Exception {
      reports = new Reports(server);
      boolean isTaken = LanDoor.isTaken(this, connecting);
      assert isTaken == connecting.f_95685_ : "A screen taken away must not connect behind it";
      return !isTaken;
    }

    boolean connects(String address) throws Exception {
      return connects(new ConnectScreen(LIST), new ReportEnvironment.Server.ThirdParty(address));
    }
  }

  private static void set(Class<?> type, String field, Object value) throws Exception {
    GlubLanAgent.find(type, field).set(null, value);
  }

  public static void main(String[] args) throws Exception {
    knowsWhichAddressesLeadHere();
    opensTheWorldInsteadOfConnecting();
    leavesOtherServersAlone();
    keepsTheWorldWhileTheHostIsAway();
  }

  private static void knowsWhichAddressesLeadHere() throws Exception {
    for (String here : new String[] {"localhost", "LOCALHOST:25565", " 127.0.0.1 ", InetAddress.getLocalHost().getHostAddress()}) assert LanDoor.leadsHere(here, PORT) : here;
    for (String away : new String[] {"", "localhost:25566", "26.255.255.254", "192.0.2.1:25565", "ana.e4mc.link", "localhost.example.com", "999.1.1.1.example"}) assert !LanDoor.leadsHere(away, PORT) : away;
  }

  private static void opensTheWorldInsteadOfConnecting() throws Exception {
    set(LanDoor.class, "offered", FOLDER);
    Game game = new Game();
    assert !game.connects("localhost");
    assert game.worlds.opened.equals(java.util.Collections.singletonList(LIST + " " + FOLDER));
    Game modded = new Game();
    assert !modded.connects(new OtherConnectScreen(), new ReportEnvironment.Server.ThirdParty("127.0.0.1")) && modded.worlds.opened.size() == 1;
    set(LanDoor.class, "offered", "Levado");
    Game late = new Game();
    assert !late.connects("localhost") && late.worlds.opened.isEmpty() && late.screen == LIST : "Loading a world that left would create an empty one";
  }

  private static void leavesOtherServersAlone() throws Exception {
    Game game = new Game();
    assert game.connects("mc.example.com") && game.connects("localhost:25570");
    assert game.connects(new ConnectScreen(LIST), new ReportEnvironment.Server.Realm()) && game.connects(new ConnectScreen(LIST), null);
    set(LanDoor.class, "offered", null);
    assert game.connects("localhost") : "The world is not in this game";
    assert game.worlds.opened.isEmpty();
  }

  private static void keepsTheWorldWhileTheHostIsAway() throws Exception {
    set(LanStay.class, "held", new Server());
    Game game = new Game();
    assert !game.connects("localhost") && LanStay.isReturnAsked() && game.screen == null : "Back to their own world";
    set(LanStay.class, "wantsReturn", false);
    assert !game.connects("mc.example.com") && !LanStay.isReturnAsked();
    assert ((DisconnectedScreen) game.screen).reason.contains("Parar") : "It would have ended the world for everyone";
    assert LanStay.heldServer() != null;
    set(LanStay.class, "held", null);

    set(LanStay.class, "returningSince", System.currentTimeMillis());
    Game returning = new Game();
    assert !returning.connects("mc.example.com") && !returning.connects("localhost");
    assert returning.screen == null && !LanStay.isReturnAsked() && !LanStay.hasReturnFailed() : "Nothing in the way of the return";
  }
}
