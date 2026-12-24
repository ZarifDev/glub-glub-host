import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.lang.instrument.Instrumentation;
import java.lang.reflect.Method;
import java.net.BindException;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;

/**
 * Loaded by the app, through LanAgentLoader, into the player's running game, with no mod: opens the group's world to LAN and obeys the
 * app over a loopback socket. In a dedicated server, already open, it only obeys.
 *
 * <p>args: "port;token;gameDir", the folder empty when the app does not know it. From the app: "names", as GameNames takes it, "config levelName
 * isOnlineMode isPvpAllowed port mayHostUseCommands maxPlayers flight idleMinutes monsters animals", tab separated and empty for what the
 * game decides, or "dedicated", "offer folder" with the world's folder, empty when it is no longer this game's, then commands as typed into
 * a server. To the app: the token, "game" with the folders this one may be, then "open" or "failed reason".
 */
public class GlubLanAgent {
  // Fast only until the world is shared: the nick has to be set before the host is let in.
  private static final int LOOK_MILLISECONDS = 50;
  private static final int SETTLED_LOOK_MILLISECONDS = 250;
  // A game whose classes are not the ones known is looked at rarely: searching them all costs.
  private static final int UNKNOWN_GAME_LOOK_MILLISECONDS = 5_000;
  private static final int MENU_LOOK_MILLISECONDS = 1_000;
  private static final int SERVER_THREAD_SECONDS = 60;
  private static final String WRONG_IDENTITY = "Glub Glub: a LAN falhou, use Ligar Servidor";
  private static final String WRONG_WORLD = "Glub Glub: essa é uma cópia, abra o mundo do grupo";
  private static final String NOT_SHARED = "Glub Glub: a rede não abriu, reinicie o jogo";

  // Where each value is in the config line, after its first word.
  private static final int LEVEL_NAME = 1;
  private static final int ONLINE_MODE = 2;
  private static final int PVP = 3;
  private static final int PORT = 4;
  private static final int HOST_COMMANDS = 5;
  private static final int PLAYER_LIMIT = 6;
  private static final int FLIGHT = 7;
  private static final int IDLE_MINUTES = 8;
  private static final int MONSTERS = 9;
  private static final int ANIMALS = 10;

  private static volatile Socket current;
  private final Socket socket;
  private final PrintStream out;
  private final ConcurrentLinkedQueue<String[]> commands = new ConcurrentLinkedQueue<>();
  private volatile boolean isClosed;
  private volatile String[] config;
  private volatile boolean isDedicated;
  /** The folder, in this game's saves, of the group's world. */
  private volatile String lentFolder = "";
  private volatile String offeredFolder;
  private long lastMenuLook;
  private Class<?> minecraftClass;
  private volatile Object server;
  private volatile LanSimulation simulation;
  private LanCombat combat;
  private volatile LanTerrain terrain;
  private volatile LanRules rules;
  private volatile LanLoad load;
  private volatile String loadReport;
  private boolean isGroupWorld;
  private boolean isUnknownGame;
  private boolean hasTriedToShare;
  /** Told once for each world. */
  private boolean hasFailed;
  /** Who the account is, while the game joins as the nick instead. */
  private Object account;
  private Object accountId;

  public static void agentmain(String args, Instrumentation inst) throws Exception {
    Game.enter(inst);
    GameHooks.enter(inst);
    String[] parts = args.split(";", 3);
    // Asked again, by a new hosting: the earlier session ends with its socket.
    if (current != null) current.close();
    Socket socket = new Socket("127.0.0.1", Integer.parseInt(parts[0]));
    current = socket;
    GlubLanAgent session = new GlubLanAgent(socket);
    session.out.println(parts[1]);
    // Launchers start the game in its own folder.
    session.out.println("game\t" + System.getProperty("user.dir") + "\t" + (parts.length > 2 ? parts[2] : ""));
    start("glub-glub-lan-reader", session::read);
    start("glub-glub-lan", session::work);
  }

  private GlubLanAgent(Socket socket) throws Exception {
    this.socket = socket;
    this.out = new PrintStream(socket.getOutputStream(), true, "UTF-8");
  }

  private static void start(String name, Runnable task) {
    Thread thread = new Thread(task, name);
    thread.setDaemon(true);
    thread.start();
  }

  private void read() {
    try (BufferedReader in = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8))) {
      for (String line = in.readLine(); line != null; line = in.readLine()) {
        if (line.startsWith("names\t")) GameNames.learn(line);
        else if (line.startsWith("config\t")) config = line.split("\t", -1);
        else if (line.equals("dedicated")) isDedicated = true;
        else if (line.startsWith("offer\t")) lentFolder = line.split("\t", -1)[1];
        else commands.add(line.split(" ", 3));
      }
    } catch (Exception closed) {
      // The app is gone.
    }
    isClosed = true;
  }

  private void work() {
    // An earlier session of the app may have left it open.
    closeDoor();
    while (!isClosed) {
      try {
        try {
          look();
        } catch (Throwable error) {
          // Never the end of the agent: it is what keeps the host from playing under the wrong identity.
          // Another version of the game has other names, so only trouble with the group's world is reported.
          if (!hasFailed) {
            if (isGroupWorld) fail(error);
            else error.printStackTrace();
          }
          hasFailed = true;
          Thread.sleep(SETTLED_LOOK_MILLISECONDS);
        }
        Thread.sleep(isUnknownGame ? UNKNOWN_GAME_LOOK_MILLISECONDS : isDedicated || hasTriedToShare ? SETTLED_LOOK_MILLISECONDS : LOOK_MILLISECONDS);
      } catch (InterruptedException closing) {
        break;
      }
    }
    attempt(this::giveBackIdentity);
    if (simulation != null) attempt(() -> onServerThread(this::restoreSimulation));
    LanRules applied = rules;
    if (applied != null && current == socket) attempt(() -> onServerThread(applied::release));
    if (current == socket) {
      // Nobody would be left to close a held world, nor to send what is played there.
      LanStay.quit();
      closeDoor();
    }
  }

  private void look() throws Exception {
    if (isDedicated ? reachDedicatedServer() : config != null && reachGroupWorld()) tend();
  }

  /** Whether it is open: once closed, what is asked of it would run outside its thread. */
  private boolean reachDedicatedServer() throws Exception {
    if (server == null) {
      Class<?> type = Game.findLoaded("DedicatedServer");
      if (type == null) return false;
      Thread.currentThread().setContextClassLoader(type.getClassLoader());
      // It is nowhere to be found from outside, but passes by at every tick.
      GameHooks.before(type, "tickServer", (ticking, args) -> {
        server = ticking;
        return null;
      });
    }
    return server != null && (Boolean) call(server, "isRunning");
  }

  /** Whether the group's world is the one open in this game. */
  private boolean reachGroupWorld() throws Exception {
    if (minecraftClass == null) minecraftClass = Game.findLoaded("Minecraft");
    isUnknownGame = minecraftClass == null;
    // The mods' changes to a class are looked up through the loader of the thread that asks for it: any other
    // than the game's makes loading one fail.
    if (!isUnknownGame && Thread.currentThread().getContextClassLoader() != minecraftClass.getClassLoader()) {
      Thread.currentThread().setContextClassLoader(minecraftClass.getClassLoader());
      attempt(() -> LanHide.meetDesktop(minecraftClass.getClassLoader()));
    }
    // Nothing of the game is touched before a world is opening: looking into its classes while it is still
    // starting loads them ahead of the mods that change them, which breaks.
    boolean isWorldRunning = !isUnknownGame && (server != null || hasServerThread());
    if (!isWorldRunning && server == null) {
      if (!isUnknownGame) attempt(this::offerWorld);
      return false;
    }
    Object minecraft = call(minecraftClass, "getInstance");
    Object running = isWorldRunning ? call(minecraft, "getSingleplayerServer") : null;
    if (running == null) running = LanStay.heldServer();
    if (running != server) {
      if (running != null && !GameWorld.isKnown(running)) return false;
      enter(running);
    }
    if (server == null || !isGroupWorld) return false;
    // Apart from the rest: trouble in a visit of the host's is no trouble with the world, which goes on.
    attempt(() -> followHost(minecraft));
    // Publishing reads the character on screen, which only exists some time after the host joins.
    if (!hasTriedToShare && field(minecraft, "player") != null) {
      try {
        onServerThread(this::share);
      } catch (Exception error) {
        hasTriedToShare = true;
        fail(error);
      }
    }
    return true;
  }

  /** Obeys the app and keeps an eye on how the world runs. */
  private void tend() throws Exception {
    for (String[] words = commands.poll(); words != null; words = commands.poll()) {
      String[] command = words;
      attempt(() -> onServerThread(() -> run(command)));
    }
    LanRules applied = rules;
    if (applied != null && applied.isDue()) attempt(() -> onServerThread(applied::keep));
    LanLoad monitor = load;
    String report = loadReport;
    if (report != null) {
      loadReport = null;
      if (monitor != null) {
        out.println(report + "\t" + monitor.collectionMillis() + "\t" + monitor.workers.report());
        String batch = monitor.takeTicks();
        if (batch != null) out.println(batch);
      }
    }
    long queuedAt = System.nanoTime();
    if (monitor != null) attempt(() -> {
      String trace = monitor.stalledAt(queuedAt);
      if (trace != null) out.println("stall\t" + trace);
    });
    if (monitor != null && monitor.request(queuedAt)) {
      monitor.workers.sampleCpu();
      long probeStarted = System.nanoTime();
      Object world = server;
      try {
        GameThread.run(world, () -> attempt(() -> reportLoad(world, monitor, probeStarted)));
      } catch (RuntimeException error) {
        monitor.finishSample(System.nanoTime());
        error.printStackTrace();
      }
    }
    LanTerrain ahead = terrain;
    if (ahead != null && ahead.requestSample()) {
      Object world = server;
      attempt(() -> GameThread.run(world, () -> attempt(() -> {
        if (world != server || terrain != ahead || current != socket || isClosed) return;
        long now = System.nanoTime();
        boolean busy = monitor != null && monitor.underPressure(now, TimeUnit.NANOSECONDS.toMillis(now - queuedAt), 0);
        if (monitor != null) ahead.sample(world, busy || monitor.shouldPauseTerrain(), monitor.workers.terrainBudget());
      })));
    }
  }

  /** The host may leave the world, which stays open, and come back to it. */
  private void followHost(Object minecraft) throws Exception {
    Object world = server;
    if (LanStay.isReturnAsked()) {
      onServerThread(() -> LanStay.expectOwner(world));
      if (LanStay.isReturning()) onGameThread(minecraft, () -> connect(minecraft, world));
    }
    if (!LanStay.isReturning()) return;
    if (field(minecraft, "player") != null) LanStay.endReturn();
    else if (LanStay.hasReturnFailed()) {
      onServerThread(() -> WorldOwner.set(world, null));
      onGameThread(minecraft, () -> LanStay.giveUpReturn(minecraft, world));
    }
  }

  private static void connect(Object minecraft, Object world) throws Exception {
    try {
      LanStay.connect(minecraft, world);
    } catch (Exception error) {
      LanStay.failReturn();
      throw error;
    }
  }

  /** From here on the world outlives the host's visit. Trouble leaves it closing with them, as it always did. */
  private void letHostLeave() throws Exception {
    Object minecraft = call(minecraftClass, "getInstance");
    Object world = server;
    GameThread.run(minecraft, () -> attempt(() -> {
      if (isClosed || server != world) return;
      LanHide.report(out::println);
      LanStay.watch(minecraft, world);
    }));
  }

  private void reportLoad(Object world, LanLoad monitor, long queuedAt) throws Exception {
    try {
      if (world != server || load != monitor || current != socket || isClosed) return;
      long now = System.nanoTime();
      long wait = TimeUnit.NANOSECONDS.toMillis(now - queuedAt);
      float tick = GameWorld.averageTickMillis(world);
      Object players = call(world, "getPlayerList");
      boolean busy = monitor.underPressure(now, wait, tick);
      int distance = simulatedDistance(players);
      if (monitor.collectingTicks()) attempt(() -> monitor.collectTicks((Integer) call(world, "getTickCount")));
      long peak = monitor.recentPeakMillis();
      loadReport = "load\t" + tick + "\t" + wait + "\t" + busy + "\t" + call(players, "getViewDistance") + "\t" + distance
          + "\t" + peak + "\t" + LanLoad.hasTickSpike(peak);
      if (simulation != null) updateSimulation(players, distance, tick, busy || monitor.shouldPauseTerrain(peak));
    } finally {
      monitor.sampled(System.nanoTime());
    }
  }

  private void restoreSimulation() throws Exception {
    LanSimulation active = simulation;
    if (active == null || current != socket || server == null) return;
    Object players = call(server, "getPlayerList");
    int distance = simulatedDistance(players);
    if (active.ownsDistance(distance) && distance != active.configured) simulate(players, active.configured);
  }

  private void updateSimulation(Object players, int distance, float tick, boolean busy) throws Exception {
    LanSimulation active = simulation;
    if (active == null || !active.ownsDistance(distance)) return;
    // Do not expand the simulated area during a cast, a collection or a slow server queue.
    boolean hold = (busy && tick <= LanLoad.TICK_BUDGET_MS) || combat.active(GameWorld.playersIn(players));
    int next = hold ? active.holdDistance() : active.sample(tick, (Integer) call(players, "getPlayerCount"));
    if (next != distance) simulate(players, next);
  }

  /** Before Minecraft 1.18 the game simulated all it showed. */
  private static int simulatedDistance(Object players) throws Exception {
    return (Integer) call(players, Game.hasMethod(players, "getSimulationDistance") ? "getSimulationDistance" : "getViewDistance");
  }

  private static void simulate(Object players, int distance) throws Exception {
    call(players, Game.hasMethod(players, "setSimulationDistance") ? "setSimulationDistance" : "setViewDistance", distance);
  }

  /** Minecraft runs an open world on a thread of this name. */
  private static boolean hasServerThread() {
    ThreadGroup root = Thread.currentThread().getThreadGroup();
    while (root.getParent() != null) root = root.getParent();
    Thread[] threads = new Thread[root.activeCount() * 2 + 16];
    for (int index = root.enumerate(threads, true) - 1; index >= 0; index--) {
      if (threads[index].getName().equals("Server thread")) return true;
    }
    return false;
  }

  /** Shows the world in the multiplayer list, once the game got to its menus. */
  private void offerWorld() throws Exception {
    String folder = lentFolder;
    if (folder.equals(offeredFolder) || System.currentTimeMillis() - lastMenuLook < MENU_LOOK_MILLISECONDS) return;
    lastMenuLook = System.currentTimeMillis();
    if (folder.isEmpty()) {
      closeDoor();
      return;
    }
    // Before that its classes are not to be touched.
    if (Game.findLoaded("TitleScreen") == null) return;
    // First, so trouble here is told once: it only leaves the world out of that list.
    offeredFolder = folder;
    Object minecraft = call(minecraftClass, "getInstance");
    if (minecraft == null || GameScreens.overlay(minecraft) != null || GameScreens.current(minecraft) == null) {
      offeredFolder = "";
      return;
    }
    // Not waited for: a world may start opening meanwhile, and it cannot open without the nick.
    GameThread.run(minecraft, () -> attempt(() -> {
      if (server != null || isClosed || !folder.equals(lentFolder)) return;
      try {
        LanDoor.offer(minecraft, folder, config[LEVEL_NAME], Integer.parseInt(config[PORT]), Integer.parseInt(config[PLAYER_LIMIT]));
      } catch (BindException taken) {
        // Whoever has it, such as the game that had the world before, may be leaving.
        offeredFolder = "";
      }
    }));
  }

  private void closeDoor() {
    offeredFolder = "";
    attempt(LanDoor::close);
  }

  /** A world was opened or closed. The host plays as their nick, set before the game asks who is joining. */
  private void enter(Object next) throws Exception {
    boolean isNextGroup = next != null && config[LEVEL_NAME].equals(GameWorld.nameOf(next));
    LanStay.unwatch();
    closeDoor();
    simulation = null;
    combat = null;
    terrain = null;
    rules = null;
    load = null;
    loadReport = null;
    server = next;
    isGroupWorld = isNextGroup;
    hasTriedToShare = false;
    hasFailed = false;
    commands.clear();
    for (String rule : LanRules.ASKED_OF_SERVER) GameHooks.forget(rule);
    giveBackIdentity();
    if (!isGroupWorld || isOnlineMode()) return;
    String name = ownerName();
    // Already playing: the agent arrived late, and changing who the host is now would change nothing.
    if (call(call(server, "getPlayerList"), "getPlayerByName", name) != null) return;
    if (WorldOwner.hasProfile(server)) WorldOwner.set(server, WorldOwner.asNick(LanStay.ownerOf(server)));
    else joinAsNick(name);
  }

  private String ownerName() throws Exception {
    return WorldOwner.nameOf(LanStay.ownerOf(server));
  }

  /** Before 1.19 the game enters its own world as the account, whoever the world says it belongs to. */
  private void joinAsNick(String name) throws Exception {
    Object user = call(call(minecraftClass, "getInstance"), "getUser");
    accountId = field(user, "uuid");
    account = user;
    setField(user, "uuid", WorldOwner.nickId(name).toString().replace("-", ""));
  }

  /** Other servers still ask for the account. */
  private void giveBackIdentity() throws Exception {
    if (account == null) return;
    setField(account, "uuid", accountId);
    account = null;
  }

  private boolean isOnlineMode() {
    return Boolean.parseBoolean(config[ONLINE_MODE]);
  }

  private void share() throws Exception {
    Object players = call(server, "getPlayerList");
    String name = ownerName();
    Object host = call(players, "getPlayerByName", name);
    if (host == null) return;
    hasTriedToShare = true;
    giveBackIdentity();
    attempt(() -> {
      LanRules chosen = new LanRules(server, name, config[FLIGHT], config[IDLE_MINUTES], config[MONSTERS], config[ANIMALS]);
      rules = chosen;
      chosen.start();
    });
    // Shared by an earlier session of the app, which is gone.
    if ((Boolean) call(server, "isPublished")) {
      out.println("open");
      return;
    }
    Object profile = call(host, "getGameProfile");
    // Under the account's identity the host would play, and save, an empty character.
    if (!isOnlineMode() && !WorldOwner.nickId(WorldOwner.nameOf(profile)).equals(WorldOwner.idOf(profile))) {
      out.println("failed\tidentidade");
      kick(host, WRONG_IDENTITY);
      return;
    }
    // Not attempted: shared while still asking for accounts, friends would be refused or start empty.
    call(server, "setUsesAuthentication", isOnlineMode());
    if (Boolean.parseBoolean(config[HOST_COMMANDS])) attempt(() -> allowCommands(players, profile));
    attempt(() -> limitPlayers(Integer.parseInt(config[PLAYER_LIMIT])));
    // Later versions made it a rule of the world, which goes with it.
    if (!config[PVP].isEmpty() && Game.hasMethod(server, "setPvpAllowed")) attempt(() -> call(server, "setPvpAllowed", Boolean.parseBoolean(config[PVP])));
    if (GameWorld.publish(server, Integer.parseInt(config[PORT]))) {
      out.println("open");
      attempt(this::letHostLeave);
    } else {
      out.println("failed\ta porta está ocupada");
      attempt(() -> Game.callWith(host, "sendSystemMessage", GameScreens.text(host.getClass().getClassLoader(), NOT_SHARED)));
    }
  }

  /** The latest versions no longer keep it, and only ask. */
  private void limitPlayers(int limit) throws Exception {
    Object world = server;
    Object players = call(world, "getPlayerList");
    if (Game.hasField(players, "maxPlayers")) setField(players, "maxPlayers", limit);
    else GameHooks.before(world.getClass(), LanRules.PLAYER_LIMIT, (asked, args) -> asked == world ? limit : null);
  }

  /** Left alone when the world already allows it: being listed as an operator would lower the host's level. */
  private static void allowCommands(Object players, Object profile) throws Exception {
    if (!(Boolean) callAbout(profile, players, "isOp")) callAbout(profile, players, "op");
  }

  /** Newer games ask for only a part of the profile, which they make out of it. */
  private static Object callAbout(Object profile, Object target, String name) throws Exception {
    for (Class<?> owner = target.getClass(); owner != null; owner = owner.getSuperclass()) {
      for (Method method : owner.getDeclaredMethods()) {
        if (!GameNames.isMethod(target.getClass(), name, method) || method.getParameterCount() != 1) continue;
        Class<?> taken = method.getParameterTypes()[0];
        return call(target, name, taken.isInstance(profile) ? profile : taken.getConstructor(profile.getClass()).newInstance(profile));
      }
    }
    throw new NoSuchMethodException(name);
  }

  private void run(String[] command) throws Exception {
    switch (command[0]) {
      case "prefetch-terrain": {
        int capacity = LanTerrain.capacity(Runtime.getRuntime().availableProcessors());
        if ((Boolean) call(server, "isPublished") && capacity > 0) {
          terrain = new LanTerrain(new GameTerrain(server.getClass().getClassLoader()), capacity);
        }
        break;
      }
      case "adaptive-simulation":
        if ((Boolean) call(server, "isPublished")) {
          int minimum = Integer.parseInt(command[1]);
          int chosen = simulatedDistance(call(server, "getPlayerList"));
          if (chosen <= minimum) break;
          combat = new LanCombat(server.getClass().getClassLoader());
          simulation = new LanSimulation(minimum, chosen);
        }
        break;
      case "measure-ticks":
        if (load != null) load.beginTicks((Integer) call(server, "getTickCount"), Integer.parseInt(command[1]));
        break;
      case "watch-load":
        load = new LanLoad();
        attempt(() -> load.workers.observe(call(Game.load(server.getClass().getClassLoader(), "Util"), "backgroundExecutor")));
        attempt(() -> load.observe((long[]) field(server, "tickTimes")));
        break;
      case "op":
      case "deop": {
        Object players = call(server, "getPlayerList");
        Object player = call(players, "getPlayerByName", command[1]);
        if (player == null) break;
        Object profile = call(player, "getGameProfile");
        if (command[0].equals("op")) allowCommands(players, profile);
        else callAbout(profile, players, "deop");
        break;
      }
      case "kick": {
        Object player = call(call(server, "getPlayerList"), "getPlayerByName", command[1]);
        if (player != null) kick(player, command.length > 2 ? command[2] : "");
        break;
      }
      case "show":
        LanHide.show();
        break;
      case "stop":
        terrain = null;
        GameWorld.close(server);
        break;
      case "wrong-world": {
        Object host = call(call(server, "getPlayerList"), "getPlayerByName", ownerName());
        if (host != null) kick(host, WRONG_WORLD);
        GameWorld.close(server);
        break;
      }
      default:
    }
  }

  private void kick(Object player, String reason) throws Exception {
    Object connection = field(player, "connection");
    Game.callWith(connection, "disconnect", GameScreens.text(connection.getClass().getClassLoader(), reason), reason);
  }

  interface Action {
    void run() throws Exception;
  }

  private static void attempt(Action action) {
    try {
      action.run();
    } catch (Throwable error) {
      // Not worth closing the world for; it shows in the game's log.
      error.printStackTrace();
    }
  }

  private void onServerThread(Action action) throws Exception {
    runOn(server, action);
  }

  private static void runOn(Object owner, Action action) throws Exception {
    FutureTask<Void> task = new FutureTask<>(() -> {
      action.run();
      return null;
    });
    GameThread.run(owner, task);
    try {
      task.get(SERVER_THREAD_SECONDS, TimeUnit.SECONDS);
    } catch (ExecutionException error) {
      throw (Exception) (error.getCause() instanceof Exception ? error.getCause() : error);
    }
  }

  private void fail(Throwable error) {
    error.printStackTrace();
    out.println("failed\t" + String.valueOf(error).replace('\n', ' '));
  }

  /** On the game's own thread, and waits for it. */
  private static void onGameThread(Object minecraft, Action action) throws Exception {
    runOn(minecraft, action);
  }

  private static Object call(Object target, String name, Object... args) throws Exception {
    return Game.call(target, name, args);
  }

  private static Object field(Object target, String name) throws Exception {
    return Game.field(target, name);
  }

  private static void setField(Object target, String name, Object value) throws Exception {
    Game.setField(target, name, value);
  }
}
