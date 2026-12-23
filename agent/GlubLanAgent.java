import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.lang.instrument.Instrumentation;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.net.BindException;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executor;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;

/**
 * Loaded by the app, through LanAgentLoader, into the player's running game, with no mod: opens the group's world to LAN and obeys the
 * app over a loopback socket. In a dedicated server, already open, it only obeys. The m_ and f_ names are Forge 1.20.1's, the only game it knows so far.
 *
 * <p>args: "port;token;gameDir", the folder empty when the app does not know it. From the app: "config levelName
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
  private static final String TITLE_SCREEN = "net.minecraft.client.gui.screens.TitleScreen";
  private static final String SERVER_HOOKS = "net.minecraftforge.server.ServerLifecycleHooks";
  private static final int SERVER_THREAD_SECONDS = 60;
  private static final String WRONG_IDENTITY = "Glub Glub: a LAN falhou, use Abrir servidor";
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

  private static Instrumentation instrumentation;
  private static volatile Socket current;
  private static final ClassValue<Map<String, Method>> accessors = new ClassValue<Map<String, Method>>() {
    protected Map<String, Method> computeValue(Class<?> type) {
      return new java.util.concurrent.ConcurrentHashMap<>();
    }
  };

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

  public static void agentmain(String args, Instrumentation inst) throws Exception {
    instrumentation = inst;
    String[] parts = args.split(";", 3);
    // Asked again, by a new hosting: the earlier session ends with its socket.
    if (current != null) current.close();
    Socket socket = new Socket("127.0.0.1", Integer.parseInt(parts[0]));
    current = socket;
    GlubLanAgent session = new GlubLanAgent(socket);
    session.out.println(parts[1]);
    // Launchers start the game in its own folder.
    session.out.println("game\t" + System.getProperty("user.dir") + "\t" + (parts.length > 2 ? parts[2] : ""));
    LanHide.rememberLauncher();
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
        if (line.startsWith("config\t")) config = line.split("\t", -1);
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
    boolean hasFailed = false;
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
      Class<?> hooks = findClass(SERVER_HOOKS);
      if (hooks == null) throw new ClassNotFoundException(SERVER_HOOKS);
      Thread.currentThread().setContextClassLoader(hooks.getClassLoader());
      server = call(hooks, "getCurrentServer");
    }
    return server != null && (Boolean) call(server, "m_130010_");
  }

  /** Whether the group's world is the one open in this game. */
  private boolean reachGroupWorld() throws Exception {
    if (minecraftClass == null) minecraftClass = findClass("net.minecraft.client.Minecraft");
    isUnknownGame = minecraftClass == null;
    // The mods' changes to a class are looked up through the loader of the thread that asks for it: any other
    // than the game's makes loading one fail.
    if (!isUnknownGame) Thread.currentThread().setContextClassLoader(minecraftClass.getClassLoader());
    // Nothing of the game is touched before a world is opening: looking into its classes while it is still
    // starting loads them ahead of the mods that change them, which breaks.
    boolean isWorldRunning = !isUnknownGame && (server != null || hasServerThread());
    if (!isWorldRunning && server == null) {
      if (!isUnknownGame) attempt(this::offerWorld);
      return false;
    }
    Object minecraft = call(minecraftClass, "m_91087_");
    Object running = isWorldRunning ? call(minecraft, "m_91092_") : null;
    if (running == null) running = LanStay.heldServer();
    if (running != server) enter(running);
    if (server == null || !isGroupWorld) return false;
    // Apart from the rest: trouble in a visit of the host's is no trouble with the world, which goes on.
    attempt(() -> followHost(minecraft));
    // Publishing reads the character on screen, which only exists some time after the host joins.
    if (!hasTriedToShare && field(minecraft, "f_91074_") != null) {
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
        ((Executor) world).execute(() -> attempt(() -> reportLoad(world, monitor, probeStarted)));
      } catch (RuntimeException error) {
        monitor.finishSample(System.nanoTime());
        error.printStackTrace();
      }
    }
    LanTerrain ahead = terrain;
    if (ahead != null && ahead.requestSample()) {
      Object world = server;
      attempt(() -> ((Executor) world).execute(() -> attempt(() -> {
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
    if (field(minecraft, "f_91074_") != null) LanStay.endReturn();
    else if (LanStay.hasReturnFailed()) {
      onServerThread(() -> LanStay.setOwner(world, null));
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
    Object minecraft = call(minecraftClass, "m_91087_");
    Object world = server;
    ((Executor) minecraft).execute(() -> attempt(() -> {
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
      float tick = (Float) call(world, "m_129903_");
      Object players = call(world, "m_6846_");
      boolean busy = monitor.underPressure(now, wait, tick);
      int distance = (Integer) call(players, "m_184213_");
      if (monitor.collectingTicks()) attempt(() -> monitor.collectTicks((Integer) call(world, "m_129921_")));
      long peak = monitor.recentPeakMillis();
      loadReport = "load\t" + tick + "\t" + wait + "\t" + busy + "\t" + call(players, "m_11312_") + "\t" + distance
          + "\t" + peak + "\t" + LanLoad.hasTickSpike(peak);
      if (simulation != null) updateSimulation(players, distance, tick, busy || monitor.shouldPauseTerrain(peak));
    } finally {
      monitor.sampled(System.nanoTime());
    }
  }

  private void restoreSimulation() throws Exception {
    LanSimulation active = simulation;
    if (active == null || current != socket || server == null) return;
    Object players = call(server, "m_6846_");
    int distance = (Integer) call(players, "m_184213_");
    if (active.ownsDistance(distance) && distance != active.configured) call(players, "m_184211_", active.configured);
  }

  private void updateSimulation(Object players, int distance, float tick, boolean busy) throws Exception {
    LanSimulation active = simulation;
    if (active == null || !active.ownsDistance(distance)) return;
    // Do not expand the simulated area during a cast, a collection or a slow server queue.
    boolean hold = (busy && tick <= LanLoad.TICK_BUDGET_MS) || combat.active((Iterable<?>) call(players, "m_11314_"));
    int next = hold ? active.holdDistance() : active.sample(tick, (Integer) call(players, "m_11309_"));
    if (next != distance) call(players, "m_184211_", next);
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
    if (findClass(TITLE_SCREEN) == null) return;
    // First, so trouble here is told once: it only leaves the world out of that list.
    offeredFolder = folder;
    Object minecraft = call(minecraftClass, "m_91087_");
    if (minecraft == null || field(minecraft, "f_91081_") != null || field(minecraft, "f_91080_") == null) {
      offeredFolder = "";
      return;
    }
    // Not waited for: a world may start opening meanwhile, and it cannot open without the nick.
    ((Executor) minecraft).execute(() -> attempt(() -> {
      if (server != null || isClosed || !folder.equals(lentFolder)) return;
      try {
        LanDoor.offer(minecraft, folder, config[LEVEL_NAME], Integer.parseInt(config[PORT]));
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
    boolean isNextGroup = next != null && config[LEVEL_NAME].equals(call(call(next, "m_129910_"), "m_5462_"));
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
    commands.clear();
    if (!isGroupWorld || isOnlineMode()) return;
    Object account = LanStay.ownerOf(server);
    // Already playing: the agent arrived late, and changing who the host is now would change nothing.
    if (call(call(server, "m_6846_"), "m_11255_", call(account, "getName")) != null) return;
    String name = (String) call(account, "getName");
    Object identity = account.getClass().getConstructor(UUID.class, String.class).newInstance(nickUuid(name), name);
    attempt(() -> call(call(identity, "getProperties"), "putAll", call(account, "getProperties")));
    call(server, "m_236740_", identity);
  }

  private boolean isOnlineMode() {
    return Boolean.parseBoolean(config[ONLINE_MODE]);
  }

  private static UUID nickUuid(String nick) {
    return UUID.nameUUIDFromBytes(("OfflinePlayer:" + nick).getBytes(StandardCharsets.UTF_8));
  }

  private void share() throws Exception {
    Object players = call(server, "m_6846_");
    String name = (String) call(LanStay.ownerOf(server), "getName");
    Object host = call(players, "m_11255_", name);
    if (host == null) return;
    hasTriedToShare = true;
    attempt(() -> {
      LanRules chosen = new LanRules(server, name, config[FLIGHT], config[IDLE_MINUTES], config[MONSTERS], config[ANIMALS]);
      rules = chosen;
      chosen.start();
    });
    // Shared by an earlier session of the app, which is gone.
    if ((Boolean) call(server, "m_6992_")) {
      out.println("open");
      return;
    }
    Object profile = call(host, "m_36316_");
    // Under the account's identity the host would play, and save, an empty character.
    if (!isOnlineMode() && !nickUuid((String) call(profile, "getName")).equals(call(profile, "getId"))) {
      out.println("failed\tidentidade");
      kick(host, WRONG_IDENTITY);
      return;
    }
    // Not attempted: shared while still asking for accounts, friends would be refused or start empty.
    call(server, "m_129985_", isOnlineMode());
    if (Boolean.parseBoolean(config[HOST_COMMANDS])) attempt(() -> allowCommands(players, profile));
    attempt(() -> setField(players, "f_11193_", Integer.parseInt(config[PLAYER_LIMIT])));
    if (!config[PVP].isEmpty()) attempt(() -> call(server, "m_129997_", Boolean.parseBoolean(config[PVP])));
    if ((Boolean) call(server, "m_7386_", null, false, Integer.parseInt(config[PORT]))) {
      out.println("open");
      attempt(this::letHostLeave);
    } else {
      out.println("failed\ta porta está ocupada");
      attempt(() -> call(host, "m_213846_", text(host.getClass(), "m_213846_", NOT_SHARED)));
    }
  }

  /** Left alone when the world already allows it: being listed as an operator would lower the host's level. */
  private static void allowCommands(Object players, Object profile) throws Exception {
    if (!(Boolean) call(players, "m_11303_", profile)) call(players, "m_5749_", profile);
  }

  private void run(String[] command) throws Exception {
    switch (command[0]) {
      case "prefetch-terrain": {
        int capacity = LanTerrain.capacity(Runtime.getRuntime().availableProcessors());
        if ((Boolean) call(server, "m_6992_") && capacity > 0) {
          terrain = new LanTerrain(new ForgeTerrain(server.getClass().getClassLoader()), capacity);
        }
        break;
      }
      case "adaptive-simulation":
        if ((Boolean) call(server, "m_6992_")) {
          int minimum = Integer.parseInt(command[1]);
          int chosen = (Integer) call(call(server, "m_6846_"), "m_184213_");
          if (chosen <= minimum) break;
          combat = new LanCombat(server.getClass().getClassLoader());
          simulation = new LanSimulation(minimum, chosen);
        }
        break;
      case "measure-ticks":
        if (load != null) load.beginTicks((Integer) call(server, "m_129921_"), Integer.parseInt(command[1]));
        break;
      case "watch-load":
        load = new LanLoad();
        attempt(() -> load.workers.observe(call(Class.forName("net.minecraft.Util", false, server.getClass().getClassLoader()), "m_183991_")));
        attempt(() -> load.observe((long[]) field(server, "f_129748_")));
        break;
      case "op":
      case "deop": {
        Object players = call(server, "m_6846_");
        Object player = call(players, "m_11255_", command[1]);
        if (player == null) break;
        Object profile = call(player, "m_36316_");
        if (command[0].equals("op")) allowCommands(players, profile);
        else call(players, "m_5750_", profile);
        break;
      }
      case "kick": {
        Object player = call(call(server, "m_6846_"), "m_11255_", command[1]);
        if (player != null) kick(player, command.length > 2 ? command[2] : "");
        break;
      }
      case "show":
        LanHide.show();
        break;
      case "stop":
        terrain = null;
        call(server, "m_7570_", false);
        break;
      case "wrong-world": {
        Object host = call(call(server, "m_6846_"), "m_11255_", call(LanStay.ownerOf(server), "getName"));
        if (host != null) kick(host, WRONG_WORLD);
        call(server, "m_7570_", false);
        break;
      }
      default:
    }
  }

  private void kick(Object player, String reason) throws Exception {
    Object connection = field(player, "f_8906_");
    call(connection, "m_9942_", text(connection.getClass(), "m_9942_", reason));
  }

  /** The text class is read from the method that takes it, so it is loaded and from the right loader. */
  private static Object text(Class<?> taker, String method, String words) throws Exception {
    for (Method candidate : taker.getMethods()) {
      if (candidate.getName().equals(method) && candidate.getParameterCount() == 1) return call(candidate.getParameterTypes()[0], "m_237113_", words);
    }
    throw new NoSuchMethodException(method);
  }

  interface Action {
    void run() throws Exception;
  }

  private void attempt(Action action) {
    try {
      action.run();
    } catch (Throwable error) {
      // Not worth closing the world for; it shows in the game's log.
      error.printStackTrace();
    }
  }

  private void onServerThread(Action action) throws Exception {
    runOn((Executor) server, action);
  }

  private static void runOn(Executor thread, Action action) throws Exception {
    FutureTask<Void> task = new FutureTask<>(() -> {
      action.run();
      return null;
    });
    thread.execute(task);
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
    runOn((Executor) minecraft, action);
  }

  private static Class<?> findClass(String name) {
    for (Class<?> loaded : instrumentation.getAllLoadedClasses()) if (loaded.getName().equals(name)) return loaded;
    return null;
  }

  static void setField(Object target, String name, Object value) throws Exception {
    find(target.getClass(), name).set(target, value);
  }

  static Object field(Object target, String name) throws Exception {
    return find(target.getClass(), name).get(target);
  }

  static Field find(Class<?> type, String name) throws Exception {
    for (Class<?> owner = type; owner != null; owner = owner.getSuperclass()) {
      for (Field field : owner.getDeclaredFields()) {
        if (!field.getName().equals(name)) continue;
        open(owner);
        field.setAccessible(true);
        return field;
      }
    }
    throw new NoSuchFieldException(type.getName() + "." + name);
  }

  /** A static method when the target is a class. The arguments tell overloads apart. */
  static Object call(Object target, String name, Object... args) throws Exception {
    Class<?> type = target instanceof Class ? (Class<?>) target : target.getClass();
    // Avoid enumerating the game's methods on every poll. Overloads with arguments still need resolution.
    Map<String, Method> cached = args.length == 0 ? accessors.get(type) : null;
    Method accessor = cached == null ? null : cached.get(name);
    if (accessor != null) return accessor.invoke(target instanceof Class ? null : target);
    for (Class<?> owner = type; owner != null; owner = owner.getSuperclass()) {
      for (Method method : owner.getDeclaredMethods()) {
        if (!method.getName().equals(name) || !accepts(method.getParameterTypes(), args)) continue;
        open(owner);
        method.setAccessible(true);
        if (cached != null) cached.put(name, method);
        return method.invoke(target instanceof Class ? null : target, args);
      }
    }
    // Inherited from an interface, as Multimap's putAll is.
    for (Method method : type.getMethods()) {
      if (!method.getName().equals(name) || !accepts(method.getParameterTypes(), args)) continue;
      open(method.getDeclaringClass());
      method.setAccessible(true);
      return method.invoke(target, args);
    }
    throw new NoSuchMethodException(type.getName() + "." + name);
  }

  static boolean accepts(Class<?>[] types, Object[] args) {
    if (types.length != args.length) return false;
    for (int index = 0; index < types.length; index++) {
      Class<?> type = types[index];
      if (type == boolean.class) {
        if (!(args[index] instanceof Boolean)) return false;
      } else if (type == int.class) {
        if (!(args[index] instanceof Integer)) return false;
      } else if (args[index] != null && !type.isInstance(args[index])) {
        return false;
      }
    }
    return true;
  }

  /** Java 9+: Forge keeps the game in a named module, which has to open the package to this agent. */
  static void open(Class<?> owner) throws Exception {
    Method getModule;
    try {
      getModule = Class.class.getMethod("getModule");
    } catch (NoSuchMethodException java8) {
      return;
    }
    Object module = getModule.invoke(owner);
    Class<?> moduleClass = Class.forName("java.lang.Module");
    if (!(Boolean) moduleClass.getMethod("isNamed").invoke(module) || owner.getPackage() == null) return;
    Object mine = getModule.invoke(GlubLanAgent.class);
    if ((Boolean) moduleClass.getMethod("isOpen", String.class, moduleClass).invoke(module, owner.getPackage().getName(), mine)) return;
    Map<String, Set<Object>> opens = new HashMap<>();
    opens.put(owner.getPackage().getName(), Collections.singleton(mine));
    Method redefine = Instrumentation.class.getMethod("redefineModule", moduleClass, Set.class, Map.class, Map.class, Set.class, Map.class);
    redefine.invoke(instrumentation, module, new HashSet<>(), new HashMap<>(), opens, new HashSet<>(), new HashMap<>());
  }
}
