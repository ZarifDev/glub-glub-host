import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import net.minecraftforge.eventbus.EventBus;

/** The parts of the game that close a world, under the names the agent knows, without starting Minecraft. */
public class LanStayTest {
  private static class Singleplayer {}
  private static class Loading {}
  private static class Multiplayer {}
  private static class Failed {}
  private static class Title {}

  private static class Profile {
    final String name;
    Profile(String name) { this.name = name; }
    public String getName() { return name; }
  }

  private static class Player {
    final Profile profile;
    Player(String name) { profile = new Profile(name); }
    Object getGameProfile() { return profile; }
  }

  private static class Players {
    Object playerData = "old character";
    final List<Player> online = new ArrayList<>();
    final List<Object> saved = new ArrayList<>();
    void save(Player player) { saved.add(player); }
    Object getPlayerByName(String name) {
      for (Player player : online) if (player.profile.name.equals(name)) return player;
      return null;
    }
  }

  private static class World {
    Object loadedPlayerTag = "older character";
  }

  private static class Storage {
    Object character = "old character";
    boolean isBroken;
    void saveDataTag(Object registries, Object world, Object player) {
      if (isBroken) throw new IllegalStateException("Disk full");
      character = player != null ? player : ((World) world).loadedPlayerTag;
    }
  }

  private static class Server {
    Profile profile = new Profile("Ana");
    boolean isRunning = true;
    final Players players = new Players();
    final World world = new World();
    final Storage storageSource = new Storage();
    Object getSingleplayerProfile() { return profile; }
    void setSingleplayerProfile(Profile next) { profile = next; }
    boolean isSingleplayerOwner(Profile asked) { return profile != null && profile.name.equals(asked.name); }
    Object getPlayerList() { return players; }
    Object getWorldData() { return world; }
    Object registryAccess() { return "registries"; }
    boolean isRunning() { return isRunning; }
    boolean isShutdown() { return !isRunning; }
    void halt(boolean wait) { isRunning = false; }

    /** As the server lets a player go: told first, then it ends itself if that was its owner. */
    void logOut(Player player) throws Exception {
      try {
        LanStay.loggedOut(player);
      } catch (Exception reported) {
        assert storageSource.isBroken : reported;
      }
      players.online.remove(player);
      if (isSingleplayerOwner(player.profile)) isRunning = false;
    }
  }

  private static class Connection {
    boolean isOpen = true;
    Connection getConnection() { return this; }
    boolean isConnected() { return isOpen; }
  }

  public static class Leaving {}

  private static final EventBus bus = new EventBus();
  private static int timesTold;

  private static class Client {
    final Player host = new Player("Ana");
    Object player = host;
    final Connection connection = new Connection();
    Server singleplayerServer;
    boolean isLocalServer = true;
    Object screen = "playing";
    Object getConnection() { return connection; }
    boolean isSameThread() { return true; }
    void managedBlock(java.util.function.BooleanSupplier isOver) { assert isOver.getAsBoolean(); }
    void setScreen(Player next) { screen = next; }

    /** As the game leaves a world; answers the server it would wait for. */
    Server leave() throws Exception {
      Server played = singleplayerServer;
      connection.isOpen = false;
      LanStay.leaving(this);
      player = null;
      bus.post(new Leaving());
      Server waited = singleplayerServer;
      singleplayerServer = null;
      played.logOut(host);
      LanStay.beforeFrame(this);
      return waited;
    }
  }

  private static Client play(Server server) throws Exception {
    Client game = new Client();
    game.singleplayerServer = server;
    server.players.online.add(game.host);
    LanStay.watch(game, server);
    return game;
  }

  public static void main(String[] args) throws Exception {
    GameNames.learn("names\tSelectWorldScreen=:LanStayTest$Singleplayer\tLevelLoadingScreen=:LanStayTest$Loading\tDisconnectedScreen=:LanStayTest$Failed");
    LanHide.desktop = new FakeDesktop();
    // There is no game to hook into: the test says itself what it would ask.
    Game.find(LanStay.class, "isListening").set(null, true);
    LanStay.mods = new BusListeners(bus, Leaving.class, Collections.emptyList());
    bus.listen(Leaving.class, (event) -> timesTold++);
    tellsTheModsOnlyWhenTheWorldEnds();
    keepsTheModsHushedThroughTrouble();
    staysOpenWithoutTheHost();
    holdsWhatAnotherModLetGoOf();
    leavesNoOldCharacterBehind();
    ignoresFriendsLeaving();
    closesWhenAskedOrUnwatched();
    takesTheHostBack();
    neverSharesTheGameWithAnotherWorld();
    closesWithTheGame();
  }

  private static void tellsTheModsOnlyWhenTheWorldEnds() throws Exception {
    Server server = new Server();
    Client game = play(server);
    game.leave();
    LanStay.beforeFrame(game);
    assert timesTold == 0 : "The server still uses what a mod would forget";
    LanStay.end();
    assert timesTold == 1 && !server.isRunning;
    LanStay.beforeFrame(game);
    assert timesTold == 1 : "Once is enough";

    Server visited = new Server();
    Client back = play(visited);
    back.leave();
    LanStay.expectOwner(visited);
    Game.find(LanStay.class, "held").set(null, null);
    LanStay.beforeFrame(back);
    LanStay.endReturn();
    back.player = back.host;
    back.singleplayerServer = visited;
    LanStay.beforeFrame(back);
    assert timesTold == 1 : "The host is back in the same world";
    LanStay.unwatch();
    back.leave();
    assert timesTold == 2 : "From here on it is told as always";
  }

  private static void keepsTheModsHushedThroughTrouble() throws Exception {
    timesTold = 0;
    Server server = new Server();
    Client game = play(server);
    game.leave();
    // The app came back while the host was out.
    LanStay.watch(game, server);
    bus.post(new Leaving());
    assert timesTold == 0;
    LanStay.expectOwner(server);
    Game.find(LanStay.class, "held").set(null, null);
    LanStay.quit();
    assert timesTold == 1 && !server.isRunning && !LanStay.isReturning() : "Closing halfway back is still an end";

    Server dropped = new Server();
    Client back = play(dropped);
    back.leave();
    LanStay.expectOwner(dropped);
    back.player = back.host;
    back.singleplayerServer = dropped;
    back.leave();
    assert !LanStay.isReturning() && LanStay.heldServer() == dropped : "Dropped right after coming back, they are out again";
    LanStay.quit();
  }

  private static void staysOpenWithoutTheHost() throws Exception {
    Server server = new Server();
    Client game = play(server);
    LanStay.leaving(game);
    assert game.singleplayerServer == server : "Still playing";
    assert server.profile != null : "While they play, the host is the owner as in any LAN";
    assert game.leave() == null && server.isRunning && LanStay.heldServer() == server;
    assert server.profile == null && ((Profile) LanStay.ownerOf(server)).name.equals("Ana");
    LanStay.end();
    assert !server.isRunning && LanStay.heldServer() == null;
  }

  private static void holdsWhatAnotherModLetGoOf() throws Exception {
    Server server = new Server();
    Client game = play(server);
    // It takes the server out of the game before anyone is asked.
    game.connection.isOpen = false;
    game.singleplayerServer = null;
    game.player = null;
    server.logOut(game.host);
    assert server.isRunning && LanStay.heldServer() == server : "Nobody would ever close it";
    LanStay.end();
    assert !server.isRunning;
  }

  private static void leavesNoOldCharacterBehind() throws Exception {
    Server server = new Server();
    Client game = play(server);
    game.leave();
    assert server.players.saved.equals(Collections.singletonList(game.host));
    assert server.players.playerData == null && server.world.loadedPlayerTag == null && server.storageSource.character == null;
    LanStay.end();

    Server broken = new Server();
    broken.storageSource.isBroken = true;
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
    Client asked = play(stopping);
    stopping.isRunning = false;
    assert asked.leave() == stopping && stopping.profile != null && LanStay.heldServer() == null;

    Server alone = new Server();
    Client unwatched = play(alone);
    LanStay.unwatch();
    assert unwatched.leave() == alone && !alone.isRunning && LanStay.heldServer() == null;
  }

  private static void takesTheHostBack() throws Exception {
    Server server = new Server();
    Client game = play(server);
    assert !LanStay.opens(Singleplayer.class) && !LanStay.isReturnAsked() : "Nothing to go back to while playing";
    game.leave();
    assert !LanStay.opens(Title.class) && !LanStay.isReturnAsked();
    assert LanStay.opens(Singleplayer.class) && LanStay.isReturnAsked() && server.isRunning;

    server.players.online.add(game.host);
    LanStay.expectOwner(server);
    assert !LanStay.isReturning() && LanStay.isReturnAsked() : "Still saying goodbye";
    server.players.online.clear();
    LanStay.expectOwner(server);
    assert LanStay.isReturning() && !LanStay.isReturnAsked() && server.profile.name.equals("Ana");
    assert LanStay.opens(Singleplayer.class) && !LanStay.isReturnAsked() && !LanStay.hasReturnFailed() : "Already on the way";

    LanStay.opens(Failed.class);
    assert LanStay.hasReturnFailed();
    WorldOwner.set(server, null);
    LanStay.giveUpReturn(game, server);
    assert !LanStay.isReturning() && LanStay.heldServer() == server && game.singleplayerServer == null && !game.isLocalServer && game.screen == null;
    LanStay.end();
  }

  private static void neverSharesTheGameWithAnotherWorld() throws Exception {
    Server server = new Server();
    play(server).leave();
    assert !LanStay.opens(Multiplayer.class) && server.isRunning : "Only a list of servers";
    assert !LanStay.opens(Loading.class);
    assert !server.isRunning : "Another world would renumber the blocks of this one";
  }

  private static void closesWithTheGame() throws Exception {
    Server left = new Server();
    play(left).leave();
    LanStay.quit();
    assert !left.isRunning;

    Server played = new Server();
    Client game = play(played);
    LanStay.quit();
    assert game.leave() == played : "The game saves it by itself, as always";

    Server between = new Server();
    play(between).leave();
    LanStay.expectOwner(between);
    Game.find(LanStay.class, "held").set(null, null);
    LanStay.quit();
    assert !between.isRunning : "The game would wait forever for a world nobody told to end";
    LanStay.endReturn();
  }
}
