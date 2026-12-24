import java.net.InetAddress;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.gui.screens.ConnectScreen;
import net.minecraft.client.gui.screens.DisconnectedScreen;

/** Clicking a server in the multiplayer list, with the group's world in this game or not. */
public class LanDoorTest {
  private static final int PORT = 25565;
  private static final String LIST = "multiplayer list";
  private static final String FOLDER = "Amigos";

  private static class Worlds {
    final List<String> opened = new ArrayList<>();
    void openWorld(String folder, Runnable onCancel) { opened.add(folder); }
    boolean levelExists(String folder) { return folder.equals(FOLDER); }
  }

  private static class Server {
    boolean isShutdown() { return false; }
  }

  private static class Client {
    final Worlds worlds = new Worlds();
    Object screen;
    Object level;
    Object createWorldOpenFlows() { return worlds; }
    Object getLevelSource() { return worlds; }
    void setScreen(Object next) { screen = next; }

    /** Answers whether the game goes on to the server. */
    boolean connects(String host, int port) throws Exception {
      return !LanDoor.isLedElsewhere(this, new ConnectScreen(LIST), host, port);
    }

    boolean connects(String host) throws Exception {
      return connects(host, PORT);
    }
  }

  private static void set(Class<?> type, String field, Object value) throws Exception {
    Game.find(type, field).set(null, value);
  }

  public static void main(String[] args) throws Exception {
    GameNames.learn("names\tDisconnectedScreen=:net.minecraft.client.gui.screens.DisconnectedScreen\tComponent=:net.minecraft.network.chat.Component");
    knowsWhichAddressesLeadHere();
    opensTheWorldInsteadOfConnecting();
    leavesOtherServersAlone();
    keepsTheWorldWhileTheHostIsAway();
  }

  private static void knowsWhichAddressesLeadHere() throws Exception {
    for (String here : new String[] {"localhost", "LOCALHOST", " 127.0.0.1 ", InetAddress.getLocalHost().getHostAddress()}) assert LanDoor.isThisPc(here) : here;
    for (String away : new String[] {"", "26.255.255.254", "192.0.2.1", "ana.e4mc.link", "localhost.example.com", "999.1.1.1.example"}) assert !LanDoor.isThisPc(away) : away;
  }

  private static void opensTheWorldInsteadOfConnecting() throws Exception {
    set(LanDoor.class, "offered", FOLDER);
    Client game = new Client();
    assert !game.connects("localhost");
    assert game.worlds.opened.equals(java.util.Collections.singletonList(FOLDER));
    set(LanDoor.class, "offered", "Levado");
    Client late = new Client();
    assert !late.connects("localhost") && late.worlds.opened.isEmpty() && late.screen == LIST : "Loading a world that left would create an empty one";
  }

  private static void leavesOtherServersAlone() throws Exception {
    Client game = new Client();
    assert game.connects("mc.example.com") && game.connects("localhost", 25570);
    set(LanDoor.class, "offered", null);
    assert game.connects("localhost") : "The world is not in this game";
    assert game.worlds.opened.isEmpty();
  }

  private static void keepsTheWorldWhileTheHostIsAway() throws Exception {
    set(LanStay.class, "held", new Server());
    Client game = new Client();
    assert !game.connects("localhost") && LanStay.isReturnAsked() && game.screen == null : "Back to their own world";
    set(LanStay.class, "wantsReturn", false);
    assert !game.connects("mc.example.com") && !LanStay.isReturnAsked();
    assert ((DisconnectedScreen) game.screen).reason.contains("Parar") : "It would have ended the world for everyone";
    assert LanStay.heldServer() != null;
    set(LanStay.class, "held", null);

    set(LanStay.class, "returningSince", System.currentTimeMillis());
    Client returning = new Client();
    assert !returning.connects("mc.example.com") && !returning.connects("localhost");
    assert returning.screen == null && !LanStay.isReturnAsked() && !LanStay.hasReturnFailed() : "Nothing in the way of the return";
  }
}
