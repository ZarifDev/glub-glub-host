import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import net.minecraft.client.gui.screens.GenericDirtMessageScreen;
import net.minecraftforge.eventbus.EventBus;

/** Closing the game while it hosts, frame by frame, without starting Minecraft. */
public class LanHideTest {
  private static class Server {
    boolean isRunning = true;
    boolean isRunning() { return isRunning; }
    boolean isShutdown() { return !isRunning; }
    Object getSingleplayerProfile() { return null; }
    void halt(boolean wait) { isRunning = false; }
  }

  private static class Window {
    boolean isFullscreen;
    boolean shouldClose;
    boolean isFullscreen() { return isFullscreen; }
    void toggleFullScreen() { isFullscreen = !isFullscreen; }
  }

  private static class Sounds {
    int stops;
    void stopSounds() { stops++; }
  }

  private static class Connection {
    boolean isOpen = true;
    Connection getConnection() { return this; }
    boolean isConnected() { return isOpen; }
  }

  private static class Level {
    final Connection connection;
    Level(Connection connection) { this.connection = connection; }
    void disconnectLevel() { connection.isOpen = false; }
  }

  private static class Client {
    final Connection connection = new Connection();
    final Window window = new Window();
    final Sounds soundManager = new Sounds();
    Server singleplayerServer;
    Level level = new Level(connection);
    boolean noRender;
    Object player = "host";
    boolean running = true;
    boolean isRunning = true;
    boolean isBroken;

    Object getConnection() { return connection; }
    boolean isSameThread() { return true; }
    void managedBlock(java.util.function.BooleanSupplier isOver) { assert isOver.getAsBoolean(); }
    void setScreen(Object screen) {}
    /** Every way of closing the game ends up here, where the agent is asked first. */
    void stop() throws Exception {
      if (!LanHide.letsClose()) return;
      if (running) timesDismantled++;
      running = false;
    }

    void clearLevel(GenericDirtMessageScreen screen) throws Exception {
      if (isBroken) throw new IllegalStateException("Another mod");
      LanStay.leaving(this);
      player = null;
      if (singleplayerServer != null) singleplayerServer.isRunning = false;
      singleplayerServer = null;
      level = null;
    }

    /** Asked to close in one frame, it sees to it at the start of the next. */
    void frame() throws Exception {
      for (int turn = 0; turn < 2 && isRunning; turn++) {
        try {
          LanStay.beforeFrame(this);
        } catch (IllegalStateException | java.lang.reflect.InvocationTargetException asTheHooksDo) {
          asTheHooksDo.printStackTrace();
        }
        if (window.shouldClose && running) stop();
        isRunning = running;
      }
    }
  }

  private static final FakeDesktop desktop = new FakeDesktop();
  private static final List<String> told = new ArrayList<>();

  private static Client play(Server server, boolean isFullscreen) throws Exception {
    told.clear();
    desktop.isVisible = true;
    Client game = new Client();
    game.singleplayerServer = server;
    game.window.isFullscreen = isFullscreen;
    LanHide.report(told::add);
    LanStay.watch(game, server);
    return game;
  }

  public static class Leaving {}

  private static final EventBus bus = new EventBus();
  private static int timesDismantled;

  public static void main(String[] args) throws Exception {
    GameNames.learn("names\tMessageScreen=:net.minecraft.client.gui.screens.GenericDirtMessageScreen\tComponent=:net.minecraft.network.chat.Component");
    LanHide.desktop = desktop;
    Game.find(LanStay.class, "isListening").set(null, true);
    LanStay.mods = new BusListeners(bus, Leaving.class, java.util.Collections.emptyList());
    hidesInsteadOfClosing();
    leavesFullscreenFirst();
    closesForRealWhenTheWorldEnds();
    closesAsAlwaysWhenNotHosting();
    closesWhenHidingFails();
    hidesWhateverAskedToClose();
    ignoresClosingWhileComingBack();
    comesBackFromTheLauncher();
  }

  private static void comesBackFromTheLauncher() throws Exception {
    Client game = play(new Server(), false);
    game.window.shouldClose = true;
    game.frame();
    boolean[] isUsed = new boolean[1];
    LauncherWatch.Desktop front = new LauncherWatch.Desktop() {
      @Override public Object frontWindow() { return "launcher"; }
      @Override public String programOf(Object window) { return (String) window; }
      @Override public boolean isPressing() { return isUsed[0]; }
    };
    Game.find(LanHide.class, "launcherWatch").set(null, new LauncherWatch(front, "launcher"));
    game.frame();
    game.frame();
    assert !desktop.isVisible;
    isUsed[0] = true;
    game.frame();
    assert !desktop.isVisible : "It may be closing the launcher";
    Thread.sleep(800);
    game.frame();
    assert desktop.isVisible && LanStay.isReturnAsked() && told.equals(Arrays.asList("hidden", "shown"));
    LanStay.quit();
  }

  private static void ignoresClosingWhileComingBack() throws Exception {
    Server server = new Server();
    Client game = play(server, false);
    Game.find(LanStay.class, "returningSince").set(null, System.currentTimeMillis());
    game.window.shouldClose = true;
    game.frame();
    assert game.isRunning && server.isRunning && desktop.isVisible : "Closing here would end the world for everyone";
    LanStay.endReturn();
  }

  private static void hidesInsteadOfClosing() throws Exception {
    Server server = new Server();
    Client game = play(server, false);
    game.frame();
    assert desktop.isVisible && game.level != null : "Nobody closed anything";
    game.window.shouldClose = true;
    game.frame();
    assert game.isRunning && server.isRunning && !desktop.isVisible && game.level == null;
    assert timesDismantled == 0 : "The mods are still needed";
    game.frame();
    assert game.noRender && game.soundManager.stops > 0 : "Hidden, it neither draws nor plays";
    LanHide.show();
    game.frame();
    assert desktop.isVisible && !game.noRender && LanStay.isReturnAsked();
    assert told.equals(Arrays.asList("hidden", "shown"));
    LanStay.quit();
  }

  private static void leavesFullscreenFirst() throws Exception {
    Client game = play(new Server(), true);
    game.window.shouldClose = true;
    game.frame();
    game.frame();
    game.frame();
    assert !desktop.isVisible && !game.window.isFullscreen;
    LanHide.show();
    game.frame();
    assert desktop.isVisible && game.window.isFullscreen : "It comes back as it was";
    LanStay.quit();
  }

  private static void closesForRealWhenTheWorldEnds() throws Exception {
    Server server = new Server();
    Client game = play(server, false);
    game.window.shouldClose = true;
    game.frame();
    server.isRunning = false;
    game.frame();
    assert !game.isRunning : "A game with no window and no world would be left running unseen";
  }

  private static void closesAsAlwaysWhenNotHosting() throws Exception {
    Server server = new Server();
    Client game = play(server, false);
    LanStay.unwatch();
    game.window.shouldClose = true;
    game.frame();
    assert !game.isRunning && desktop.isVisible && told.isEmpty();

    Server stopping = new Server();
    Client closing = play(stopping, false);
    stopping.isRunning = false;
    closing.window.shouldClose = true;
    closing.frame();
    assert !closing.isRunning && told.isEmpty() : "The app was already closing it";
  }

  private static void closesWhenHidingFails() throws Exception {
    Client game = play(new Server(), false);
    game.isBroken = true;
    game.window.shouldClose = true;
    java.io.PrintStream errors = System.err;
    System.setErr(new java.io.PrintStream(new java.io.ByteArrayOutputStream()));
    game.frame();
    System.setErr(errors);
    assert !game.isRunning && desktop.isVisible : "The close button must never stop working";
    LanStay.quit();
  }

  private static void hidesWhateverAskedToClose() throws Exception {
    Server server = new Server();
    Client game = play(server, false);
    // A button of a mod, or a key of its own, that never goes through the window.
    game.stop();
    game.frame();
    assert game.isRunning && server.isRunning && !desktop.isVisible;
    game.stop();
    game.frame();
    assert game.isRunning && server.isRunning : "Asked again with the window already gone";
    timesDismantled = 0;
    LanStay.quit();
    game.frame();
    assert !game.isRunning && timesDismantled == 1 : "The world is over, and the mods hear it as always";

    Client alone = play(new Server(), false);
    LanStay.unwatch();
    alone.stop();
    alone.frame();
    assert !alone.isRunning;
  }
}
