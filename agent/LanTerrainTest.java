import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;

public class LanTerrainTest implements LanTerrain.Engine {
  private static final int VIEW = 7;
  private static final int SERVER_VIEW = 5;
  private static final int SLOTS = 2;
  private static final int PLAYERS = 8;
  private static final int STEP = LanTerrain.CHUNK_WIDTH;
  private final List<String> requests = new ArrayList<>();
  private final List<CompletableFuture<Void>> jobs = new ArrayList<>();
  private final LanTerrain terrain = new LanTerrain(this, VIEW, SLOTS);
  private int players = PLAYERS;
  private float tickTime = 20;
  private int position;
  private boolean together;
  private Object dimension = "surface";

  public void collect(Object server, LanTerrain terrain) {
    if (!terrain.hasHeadroom(tickTime)) return;
    for (int player = 0; player < players; player++) {
      terrain.track(Integer.valueOf(player), dimension, position, together ? 0 : player * STEP, SERVER_VIEW);
    }
  }

  public CompletableFuture<?> prepare(Object world, int x, int z) {
    requests.add(world + "/" + x + "/" + z);
    CompletableFuture<Void> job = new CompletableFuture<>();
    jobs.add(job);
    return job;
  }

  private void move(int x, boolean paused) throws Exception {
    position = x;
    assert terrain.requestSample();
    assert !terrain.requestSample();
    terrain.sample(this, paused, SLOTS);
  }

  private void sharedBudget() throws Exception {
    move(0, false);
    move(STEP, false);
    assert requests.equals(List.of("surface/6/0", "surface/6/1"));
    assert jobs.stream().noneMatch(CompletableFuture::isDone);
    move(STEP * 2, false);
    assert requests.size() == SLOTS;
    jobs.forEach(job -> job.complete(null));
    move(STEP * 3, false);
    move(STEP * 4, false);
    assert requests.subList(SLOTS, requests.size()).equals(List.of("surface/9/2", "surface/9/3"));
    jobs.get(SLOTS).completeExceptionally(new IllegalStateException("Generator unavailable"));
    try {
      move(STEP * 5, false);
      throw new AssertionError("Failed generation was ignored");
    } catch (CompletionException expected) {
      assert !terrain.requestSample();
    }
  }

  private void boundaries() throws Exception {
    together = true;
    move(0, false);
    move(0, false);
    move(STEP * 10, false);
    dimension = "other";
    move(0, false);
    move(-STEP, true);
    move(-STEP * 2, false);
    tickTime = 55;
    move(-STEP * 3, false);
    tickTime = 20;
    move(0, false);
    assert requests.isEmpty();
    move(-STEP + 1, false);
    assert requests.equals(List.of("other/-6/0"));
    dimension = "surface";
    move(0, false);
    move(-STEP + 1, false);
    assert requests.equals(List.of("other/-6/0", "surface/-6/0"));
  }

  private void walking() throws Exception {
    players = 1;
    move(0, false);
    move(-1, false);
    move(0, false);
    assert requests.isEmpty();
    for (int x = 0; x <= STEP * 2; x++) move(x, false);
    assert requests.equals(List.of("surface/6/0", "surface/7/0")) : requests;
  }

  public static void main(String[] args) throws Exception {
    assert LanWorkers.budget(4, 15, 0, 0.25) == 2;
    assert LanWorkers.budget(4, 15, 3, 0.25) == 0;
    assert LanWorkers.budget(8, 15, 5, 0.25) == 1;
    assert LanWorkers.budget(16, 15, 3, 0.25) == 4;
    assert LanWorkers.budget(16, 2, 1, 0.25) == 0;
    assert LanWorkers.budget(16, 15, 0, 0.80) == 1;
    assert LanWorkers.budget(16, 15, 0, 0.95) == 0;
    assert LanWorkers.budget(6, -1, -1, -1) == 4;
    assert LanTerrain.capacity(2) == 0;
    assert LanTerrain.capacity(4) == SLOTS;
    assert LanTerrain.capacity(32) == 4;
    new LanTerrainTest().sharedBudget();
    new LanTerrainTest().boundaries();
    new LanTerrainTest().walking();
  }
}
