/** Using the launcher with the game hidden, whichever launcher it is. */
public class LauncherWatchTest {
  private static final String LAUNCHER = "C:\\Jogos\\Launcher.exe";

  /** One look of the hidden game at a time, as often as it takes. */
  private static class Desktop implements LauncherWatch.Desktop {
    private static final long LOOK_MILLISECONDS = 100;
    private static final int LOOKS_TO_STAY = 10;
    final LauncherWatch watch = new LauncherWatch(this, LAUNCHER);
    String window;
    String program;
    boolean isDown;
    long now;

    boolean look() throws Exception {
      now += LOOK_MILLISECONDS;
      return watch.isGameWanted(now);
    }

    boolean show(String nextWindow, String nextProgram) throws Exception {
      window = nextWindow;
      program = nextProgram;
      return look();
    }

    boolean click() throws Exception {
      isDown = true;
      boolean isWanted = look();
      isDown = false;
      return look() || isWanted;
    }

    boolean stay() throws Exception {
      boolean isWanted = false;
      for (int look = 0; look < LOOKS_TO_STAY; look++) isWanted |= look();
      return isWanted;
    }

    @Override public Object frontWindow() { return window; }
    @Override public String programOf(Object asking) { return program; }
    @Override public boolean isPressing() { return isDown; }
  }

  public static void main(String[] args) throws Exception {
    playsAgainInALauncherAlreadyInFront();
    playsAgainInOneThatOpensAnotherWindow();
    leavesAlonePassingByOrClosing();
    leavesOtherProgramsAlone();
    readsThisComputer();
  }

  private static void playsAgainInALauncherAlreadyInFront() throws Exception {
    Desktop desktop = new Desktop();
    // Windows puts it there when the game goes away.
    assert !desktop.show("launcher", LAUNCHER.toLowerCase()) && !desktop.stay();
    assert !desktop.click() && desktop.stay();
  }

  private static void playsAgainInOneThatOpensAnotherWindow() throws Exception {
    Desktop desktop = new Desktop();
    desktop.show("launcher", LAUNCHER);
    desktop.click();
    assert !desktop.show(null, null) && !desktop.show("console", LAUNCHER);
    assert desktop.stay();
  }

  private static void leavesAlonePassingByOrClosing() throws Exception {
    Desktop desktop = new Desktop();
    desktop.isDown = true;
    desktop.show("launcher", LAUNCHER);
    desktop.look();
    desktop.isDown = false;
    assert !desktop.stay() : "Only brought to the front";
    desktop.click();
    assert !desktop.show("desktop", "C:\\Windows\\explorer.exe") && !desktop.stay() : "Closed or minimized";
    assert !desktop.show("launcher", LAUNCHER) && !desktop.stay() : "An old click means nothing";
  }

  private static void leavesOtherProgramsAlone() throws Exception {
    Desktop desktop = new Desktop();
    desktop.show("browser", "C:\\Jogos\\Browser.exe");
    assert !desktop.click() && !desktop.stay();
    desktop.show("protected", null);
    assert !desktop.click() && !desktop.stay() : "Windows does not tell of every program";
  }

  /** Only what is there: nothing is opened or moved. */
  private static void readsThisComputer() throws Exception {
    String launcher = WindowsDesktop.launcher();
    assert launcher == null || launcher.contains(java.io.File.separator);
  }
}
