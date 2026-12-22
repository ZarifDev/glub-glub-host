import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.GenericDirtMessageScreen;
import net.minecraftforge.eventbus.EventBus;
import org.lwjgl.glfw.GLFW;

/** Closing the game while it hosts, frame by frame, without starting Minecraft. */
public class LanHideTest {
  public interface Recorder {
    void m_142759_();
    boolean m_142763_();
  }

  private static class Server {
    boolean isRunning = true;
    boolean m_130010_() { return isRunning; }
    boolean m_129782_() { return !isRunning; }
    Object m_236731_() { return null; }
    void m_7570_(boolean wait) { isRunning = false; }
  }

  private static class Window {
    boolean isFullscreen;
    long m_85439_() { return 7; }
    void m_85438_() { isFullscreen = !isFullscreen; }
  }

  private static class Sounds {
    int stops;
    void m_120405_() { stops++; }
  }

  private static class Connection {
    boolean isOpen = true;
    Connection m_104910_() { return this; }
    boolean m_129536_() { return isOpen; }
  }

  private static class Level {
    final Connection connection;
    Level(Connection connection) { this.connection = connection; }
    void m_7462_() { connection.isOpen = false; }
  }

  private static class Game {
    final Connection connection = new Connection();
    final Window f_90990_ = new Window();
    final Sounds f_91043_ = new Sounds();
    Server f_91007_;
    Level f_91073_ = new Level(connection);
    boolean f_91079_;
    Object f_91074_ = "host";
    boolean isRunning = true;
    boolean isBroken;
    Recorder f_167846_ = new Recorder() {
      public void m_142759_() {}
      public boolean m_142763_() { return false; }
    };

    Object m_91403_() { return connection; }
    boolean m_18695_() { return true; }
    void m_18701_(java.util.function.BooleanSupplier isOver) { assert isOver.getAsBoolean(); }
    void m_91152_(Object screen) {}
    void m_91395_() { isRunning = false; }

    void m_91320_(GenericDirtMessageScreen screen) {
      if (isBroken) throw new IllegalStateException("Another mod");
      f_167846_.m_142763_();
      f_91074_ = null;
      if (f_91007_ != null) f_91007_.isRunning = false;
      f_91007_ = null;
      f_91073_ = null;
    }

    void frame() {
      f_167846_.m_142759_();
      if (GLFW.isCloseAsked) m_91395_();
      GLFW.isExclusive = f_90990_.isFullscreen;
    }
  }

  private static final List<String> told = new ArrayList<>();

  private static Game play(Server server, boolean isFullscreen) throws Exception {
    told.clear();
    GLFW.isVisible = true;
    GLFW.isCloseAsked = false;
    GLFW.isExclusive = isFullscreen;
    Game game = new Game();
    game.f_91007_ = server;
    game.f_90990_.isFullscreen = isFullscreen;
    LanHide.report(told::add);
    LanStay.watch(game, server);
    return game;
  }

  public static class Leaving {}

  public static void main(String[] args) throws Exception {
    // Without Forge there is nobody to listen to.
    GlubLanAgent.find(LanStay.class, "isListening").set(null, true);
    LanStay.mods = new ModListeners(new EventBus(), Leaving.class);
    hidesInsteadOfClosing();
    leavesFullscreenFirst();
    closesForRealWhenTheWorldEnds();
    closesAsAlwaysWhenNotHosting();
    closesWhenHidingFails();
    hidesFromTheQuitButton();
    ignoresClosingWhileComingBack();
  }

  private static void ignoresClosingWhileComingBack() throws Exception {
    Server server = new Server();
    Game game = play(server, false);
    GlubLanAgent.find(LanStay.class, "returningSince").set(null, System.currentTimeMillis());
    GLFW.isCloseAsked = true;
    game.frame();
    assert game.isRunning && server.isRunning && GLFW.isVisible : "Closing here would end the world for everyone";
    LanStay.endReturn();
  }

  private static void hidesInsteadOfClosing() throws Exception {
    Server server = new Server();
    Game game = play(server, false);
    game.frame();
    assert GLFW.isVisible && game.f_91073_ != null : "Nobody closed anything";
    GLFW.isCloseAsked = true;
    game.frame();
    assert game.isRunning && server.isRunning && !GLFW.isVisible && game.f_91073_ == null;
    game.frame();
    assert game.f_91079_ && game.f_91043_.stops > 0 : "Hidden, it neither draws nor plays";
    LanHide.show();
    game.frame();
    assert GLFW.isVisible && !game.f_91079_ && LanStay.isReturnAsked();
    assert told.equals(Arrays.asList("hidden", "shown"));
    LanStay.quit();
  }

  private static void leavesFullscreenFirst() throws Exception {
    Game game = play(new Server(), true);
    GLFW.isCloseAsked = true;
    game.frame();
    game.frame();
    assert !GLFW.isVisible && !game.f_90990_.isFullscreen;
    LanHide.show();
    game.frame();
    assert GLFW.isVisible && game.f_90990_.isFullscreen : "It comes back as it was";
    LanStay.quit();
  }

  private static void closesForRealWhenTheWorldEnds() throws Exception {
    Server server = new Server();
    Game game = play(server, false);
    GLFW.isCloseAsked = true;
    game.frame();
    server.isRunning = false;
    game.frame();
    assert !game.isRunning : "A game with no window and no world would be left running unseen";
  }

  private static void closesAsAlwaysWhenNotHosting() throws Exception {
    Server server = new Server();
    Game game = play(server, false);
    LanStay.unwatch();
    GLFW.isCloseAsked = true;
    game.frame();
    assert !game.isRunning && GLFW.isVisible && told.isEmpty();

    Server stopping = new Server();
    Game closing = play(stopping, false);
    stopping.isRunning = false;
    GLFW.isCloseAsked = true;
    closing.frame();
    assert !closing.isRunning && told.isEmpty() : "The app was already closing it";
  }

  private static void closesWhenHidingFails() throws Exception {
    Game game = play(new Server(), false);
    game.isBroken = true;
    GLFW.isCloseAsked = true;
    java.io.PrintStream errors = System.err;
    System.setErr(new java.io.PrintStream(new java.io.ByteArrayOutputStream()));
    game.frame();
    System.setErr(errors);
    assert !game.isRunning && GLFW.isVisible : "The close button must never stop working";
    LanStay.quit();
  }

  private static void hidesFromTheQuitButton() throws Exception {
    Game game = play(new Server(), false);
    Button quit = new Button("menu.quit", (button) -> game.m_91395_());
    int[] options = new int[1];
    Button other = new Button("menu.options", (button) -> options[0]++);
    LanHide.watchQuitButtons(game, Arrays.asList(quit, other, "not a button"));
    LanHide.watchQuitButtons(game, Arrays.asList(quit, other));
    other.press();
    assert options[0] == 1;
    quit.press();
    assert game.isRunning && !GLFW.isVisible;
    LanStay.quit();
    game.frame();
    assert !game.isRunning;

    Game alone = play(new Server(), false);
    Button usual = new Button("menu.quit", (button) -> alone.m_91395_());
    LanHide.watchQuitButtons(alone, Arrays.asList(usual));
    LanStay.unwatch();
    usual.press();
    assert !alone.isRunning;
  }
}
