import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

public class LanRulesTest {
  public static class Player {
    int refreshed;
    public void resetLastActionTime() { refreshed++; }
  }

  public static class Players {
    final Player host = new Player();
    public Object getPlayerByName(String name) { return name.equals("Host") ? host : null; }
  }

  public static class Level {
    String spawning = "game";
    public void setSpawnSettings(boolean monsters, boolean animals) { spawning = monsters + "," + animals; }
  }

  public static class Server {
    final Players players = new Players();
    final List<Level> levels = Arrays.asList(new Level(), new Level());
    final List<String> changes = new ArrayList<>();
    boolean isPeaceful;
    public void setFlightAllowed(boolean isAllowed) { changes.add("flight " + isAllowed); }
    public void setPlayerIdleTimeout(int minutes) { changes.add("idle " + minutes); }
    public boolean isSpawningMonsters() { return !isPeaceful; }
    public boolean isSpawningAnimals() { return true; }
    public Object getPlayerList() { return players; }
    public Iterable<Level> getAllLevels() { return levels; }
  }

  public static void main(String[] args) throws Exception {
    leavesTheGameAloneWithoutAChoice();
    sparesTheHostFromTheIdleLimit();
    stopsOnlyWhatWasTurnedOff();
  }

  private static void leavesTheGameAloneWithoutAChoice() throws Exception {
    Server server = new Server();
    LanRules rules = new LanRules(server, "Host", "", "", "", "");
    rules.start();
    rules.release();
    assert server.changes.isEmpty() : server.changes;
    assert server.levels.get(0).spawning.equals("game");
    assert server.players.host.refreshed == 0 && !rules.isDue();
  }

  private static void sparesTheHostFromTheIdleLimit() throws Exception {
    Server server = new Server();
    LanRules rules = new LanRules(server, "Host", "false", "5", "true", "true");
    rules.start();
    assert server.changes.equals(Arrays.asList("flight false", "idle 5")) : server.changes;
    assert server.players.host.refreshed == 1;
    assert server.levels.get(0).spawning.equals("game");
    rules.release();
    assert server.changes.get(2).equals("idle 0");
  }

  private static void stopsOnlyWhatWasTurnedOff() throws Exception {
    Server server = new Server();
    LanRules rules = new LanRules(server, "Host", "", "0", "", "false");
    rules.start();
    for (Level level : server.levels) assert level.spawning.equals("true,false") : level.spawning;
    server.isPeaceful = true;
    rules.keep();
    assert server.levels.get(1).spawning.equals("false,false");
    assert server.players.host.refreshed == 0;
  }
}
