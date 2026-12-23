import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import net.minecraftforge.eventbus.EventBus;

/** The parts of the game that close a world, under the names the agent knows, without starting Minecraft. */
public class LanStayTest {
  private static final String SCREENS = "net.minecraft.client.gui.screens.";
  private static final String SINGLEPLAYER = SCREENS + "worldselection.SelectWorldScreen";
  private static final String LOADING = SCREENS + "LevelLoadingScreen";
  private static final String MULTIPLAYER = SCREENS + "multiplayer.JoinMultiplayerScreen";
  private static final String FAILED = SCREENS + "DisconnectedScreen";
  private static final String TITLE = SCREENS + "TitleScreen";

  public interface Recorder {
    void m_142759_();
    void m_142758_();
    boolean m_142763_();
    int frames();
  }

  private static class Profile {
    final String name;
    Profile(String name) { this.name = name; }
    public String getName() { return name; }
  }

  private static class Player {
    final Profile profile;
    Player(String name) { profile = new Profile(name); }
    Object m_36316_() { return profile; }
  }

  private static class Players {
    Object f_120001_ = "old character";
    final List<Player> online = new ArrayList<>();
    final List<Object> saved = new ArrayList<>();
    void m_6765_(Player player) { saved.add(player); }
    Object m_11255_(String name) {
      for (Player player : online) if (player.profile.name.equals(name)) return player;
      return null;
    }
  }

  private static class World {
    Object f_78455_ = "older character";
  }

  private static class Storage {
    Object character = "old character";
    boolean isBroken;
    void m_78290_(Object registries, Object world, Object player) {
      if (isBroken) throw new IllegalStateException("Disk full");
      character = player != null ? player : ((World) world).f_78455_;
    }
  }

  private static class Server {
    Profile profile = new Profile("Ana");
    boolean isRunning = true;
    final Players players = new Players();
    final World world = new World();
    final Storage f_129744_ = new Storage();
    Object m_236731_() { return profile; }
    void m_236740_(Profile next) { profile = next; }
    boolean m_7779_(Profile asked) { return profile != null && profile.name.equals(asked.name); }
    Object m_6846_() { return players; }
    Object m_129910_() { return world; }
    Object m_206579_() { return "registries"; }
    boolean m_130010_() { return isRunning; }
    boolean m_129782_() { return !isRunning; }
    void m_7570_(boolean wait) { isRunning = false; }

    /** As the server lets a player go: told first, then it ends itself if that was its owner. */
    void logOut(Player player) throws Exception {
      try {
        LanStay.loggedOut(player);
      } catch (Exception reported) {
        assert f_129744_.isBroken : reported;
      }
      players.online.remove(player);
      if (m_7779_(player.profile)) isRunning = false;
    }
  }

  private static class Connection {
    boolean isOpen = true;
    Connection m_104910_() { return this; }
    boolean m_129536_() { return isOpen; }
  }

  private static class Glass {
    long m_85439_() { return 7; }
  }

  public static class Leaving {}

  private static final EventBus bus = new EventBus();
  private static int timesTold;

  private static class Game {
    final Player host = new Player("Ana");
    Object f_91074_ = host;
    final Connection connection = new Connection();
    Server f_91007_;
    boolean f_91010_ = true;
    Object screen = "playing";
    final Glass f_90990_ = new Glass();
    Recorder f_167846_ = new Recorder() {
      public void m_142759_() {}
      public void m_142758_() {}
      public boolean m_142763_() { return false; }
      public int frames() { return 7; }
    };
    Object m_91403_() { return connection; }
    boolean m_18695_() { return true; }
    void m_18701_(java.util.function.BooleanSupplier isOver) { assert isOver.getAsBoolean(); }
    void m_91152_(Player next) { screen = next; }

    /** As the game leaves a world; answers the server it would wait for. */
    Server leave() throws Exception {
      Server played = f_91007_;
      connection.isOpen = false;
      f_167846_.m_142763_();
      f_91074_ = null;
      bus.post(new Leaving());
      Server waited = f_91007_;
      f_91007_ = null;
      played.logOut(host);
      return waited;
    }
  }

  private static Game play(Server server) throws Exception {
    Game game = new Game();
    game.f_91007_ = server;
    server.players.online.add(game.host);
    LanStay.watch(game, server);
    return game;
  }

  public static void main(String[] args) throws Exception {
    // Without Forge there is nobody to listen to: the test says itself what Forge would.
    GlubLanAgent.find(LanStay.class, "isListening").set(null, true);
    LanStay.mods = new ModListeners(bus, Leaving.class);
    bus.listen(Leaving.class, (event) -> timesTold++);
    tellsTheModsOnlyWhenTheWorldEnds();
    keepsTheModsHushedThroughTrouble();
    staysOpenWithoutTheHost();
    leavesNoOldCharacterBehind();
    ignoresFriendsLeaving();
    closesWhenAskedOrUnwatched();
    takesTheHostBack();
    neverSharesTheGameWithAnotherWorld();
    closesWithTheGame();
  }

  private static void tellsTheModsOnlyWhenTheWorldEnds() throws Exception {
    Server server = new Server();
    Game game = play(server);
    game.leave();
    game.f_167846_.m_142759_();
    assert timesTold == 0 : "The server still uses what a mod would forget";
    LanStay.end();
    assert timesTold == 1 && !server.isRunning;
    game.f_167846_.m_142759_();
    assert timesTold == 1 : "Once is enough";

    Server visited = new Server();
    Game back = play(visited);
    back.leave();
    LanStay.expectOwner(visited);
    GlubLanAgent.find(LanStay.class, "held").set(null, null);
    back.f_167846_.m_142759_();
    LanStay.endReturn();
    back.f_91074_ = back.host;
    back.f_91007_ = visited;
    back.f_167846_.m_142759_();
    assert timesTold == 1 : "The host is back in the same world";
    LanStay.unwatch();
    back.leave();
    assert timesTold == 2 : "From here on it is told as always";
  }

  private static void keepsTheModsHushedThroughTrouble() throws Exception {
    timesTold = 0;
    Server server = new Server();
    Game game = play(server);
    game.leave();
    // The app came back while the host was out.
    LanStay.watch(game, server);
    bus.post(new Leaving());
    assert timesTold == 0;
    LanStay.expectOwner(server);
    GlubLanAgent.find(LanStay.class, "held").set(null, null);
    LanStay.quit();
    assert timesTold == 1 && !server.isRunning && !LanStay.isReturning() : "Closing halfway back is still an end";

    Server dropped = new Server();
    Game back = play(dropped);
    back.leave();
    LanStay.expectOwner(dropped);
    back.f_91074_ = back.host;
    back.f_91007_ = dropped;
    back.leave();
    assert !LanStay.isReturning() && LanStay.heldServer() == dropped : "Dropped right after coming back, they are out again";
    LanStay.quit();
  }

  private static void staysOpenWithoutTheHost() throws Exception {
    Server server = new Server();
    Game game = play(server);
    assert game.f_167846_.frames() == 7;
    assert !game.f_167846_.m_142763_() && game.f_91007_ == server : "Still playing";
    assert server.profile != null : "While they play, the host is the owner as in any LAN";
    assert game.leave() == null && server.isRunning && LanStay.heldServer() == server;
    assert server.profile == null && ((Profile) LanStay.ownerOf(server)).name.equals("Ana");
    LanStay.end();
    assert !server.isRunning && LanStay.heldServer() == null;
  }

  private static void leavesNoOldCharacterBehind() throws Exception {
    Server server = new Server();
    Game game = play(server);
    game.leave();
    assert server.players.saved.equals(Collections.singletonList(game.host));
    assert server.players.f_120001_ == null && server.world.f_78455_ == null && server.f_129744_.character == null;
    LanStay.end();

    Server broken = new Server();
    broken.f_129744_.isBroken = true;
    play(broken).leave();
    assert !broken.isRunning && LanStay.heldServer() == null : "The world has to close with its owner";
  }

  private static void ignoresFriendsLeaving() throws Exception {
    Server server = new Server();
    play(server);
    server.logOut(new Player("Bia"));
    assert server.isRunning && server.profile != null && server.players.saved.isEmpty();
    LanStay.unwatch();
  }

  private static void closesWhenAskedOrUnwatched() throws Exception {
    Server stopping = new Server();
    Game asked = play(stopping);
    stopping.isRunning = false;
    assert asked.leave() == stopping && stopping.profile != null && LanStay.heldServer() == null;

    Server alone = new Server();
    Game unwatched = play(alone);
    LanStay.unwatch();
    assert unwatched.leave() == alone && !alone.isRunning && LanStay.heldServer() == null;
  }

  private static void takesTheHostBack() throws Exception {
    Server server = new Server();
    Game game = play(server);
    assert !LanStay.opens(SINGLEPLAYER) && !LanStay.isReturnAsked() : "Nothing to go back to while playing";
    game.leave();
    assert !LanStay.opens(TITLE) && !LanStay.isReturnAsked();
    assert LanStay.opens(SINGLEPLAYER) && LanStay.isReturnAsked() && server.isRunning;

    server.players.online.add(game.host);
    LanStay.expectOwner(server);
    assert !LanStay.isReturning() && LanStay.isReturnAsked() : "Still saying goodbye";
    server.players.online.clear();
    LanStay.expectOwner(server);
    assert LanStay.isReturning() && !LanStay.isReturnAsked() && server.profile.name.equals("Ana");
    assert LanStay.opens(SINGLEPLAYER) && !LanStay.isReturnAsked() && !LanStay.hasReturnFailed() : "Already on the way";

    LanStay.opens(FAILED);
    assert LanStay.hasReturnFailed();
    LanStay.setOwner(server, null);
    LanStay.giveUpReturn(game, server);
    assert !LanStay.isReturning() && LanStay.heldServer() == server && game.f_91007_ == null && !game.f_91010_ && game.screen == null;
    LanStay.end();
  }

  private static void neverSharesTheGameWithAnotherWorld() throws Exception {
    Server server = new Server();
    play(server).leave();
    assert !LanStay.opens(MULTIPLAYER) && server.isRunning : "Only a list of servers";
    assert !LanStay.opens(LOADING);
    assert !server.isRunning : "Another world would renumber the blocks of this one";
  }

  private static void closesWithTheGame() throws Exception {
    Server left = new Server();
    play(left).leave();
    LanStay.quit();
    assert !left.isRunning;

    Server played = new Server();
    Game game = play(played);
    LanStay.quit();
    assert game.leave() == played : "The game saves it by itself, as always";

    Server between = new Server();
    play(between).leave();
    LanStay.expectOwner(between);
    GlubLanAgent.find(LanStay.class, "held").set(null, null);
    LanStay.quit();
    assert !between.isRunning : "The game would wait forever for a world nobody told to end";
    LanStay.endReturn();
  }
}
