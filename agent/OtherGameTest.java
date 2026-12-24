import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.lang.instrument.Instrumentation;
import java.lang.reflect.Proxy;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/** Opens the group's world in games that call their parts by other names, from the socket to the open world, without starting Minecraft. */
public class OtherGameTest {
  private static final int WAIT_MILLISECONDS = 5_000;
  private static final String ACCOUNT_ID = "0123456789abcdef0123456789abcdef";

  public record Traits(String skin) {}
  public record NewProfile(UUID id, String name, Traits properties) {
    public NewProfile(UUID id, String name) { this(id, name, new Traits("")); }
  }
  public record PersonId(UUID id, String name) {
    public PersonId(NewProfile profile) { this(profile.id(), profile.name()); }
  }
  public static class OldProfile {
    private final UUID id;
    private final String name;
    public OldProfile(UUID id, String name) { this.id = id; this.name = name; }
    public UUID getId() { return id; }
    public String getName() { return name; }
  }
  public record Words(String text) {
    public static Words written(String text) { return new Words(text); }
  }
  public enum Reach { OFF, LAN }
  public enum Mode { SURVIVAL, CREATIVE }

  static class Door {
    String goodbye;
    void end(Words words) { goodbye = words.text(); }
  }
  static class Person {
    final Object profile;
    final Door door = new Door();
    Person(Object profile) { this.profile = profile; }
    Object about() { return profile; }
  }
  static class People {
    final List<Person> online = new ArrayList<>();
    int most = 8;
    final List<Object> operators = new ArrayList<>();
    Person named(String name) {
      for (Person person : online) if (nameOf(person.profile).equals(name)) return person;
      return null;
    }
  }
  static class NewPeople extends People {
    boolean rules(PersonId id) { return operators.contains(id); }
    void promote(PersonId id) { operators.add(id); }
  }
  static class OldPeople extends People {
    boolean rules(OldProfile profile) { return operators.contains(profile); }
    void promote(OldProfile profile) { operators.add(profile); }
  }
  static class World {
    String title() { return "Mundo"; }
  }
  static class Server implements Executor {
    final ExecutorService thread = Executors.newSingleThreadExecutor((task) -> new Thread(task, "Server thread"));
    final People people;
    volatile boolean isOpen, asksAccounts = true, isOver;
    volatile Object reach;
    volatile int port;
    Server(People people) { this.people = people; thread.execute(() -> {}); }
    @Override public void execute(Runnable task) { thread.execute(task); }
    boolean lives() { return !isOver; }
    boolean hasEnded() { return isOver; }
    World world() { return new World(); }
    People people() { return people; }
    boolean isShared() { return isOpen; }
    void askAccounts(boolean asks) { asksAccounts = asks; }
    void end(boolean waits) { isOver = true; thread.shutdown(); }
  }
  static class NewServer extends Server {
    volatile NewProfile owner = new NewProfile(UUID.randomUUID(), "Ana", new Traits("azul"));
    NewServer() { super(new NewPeople()); }
    NewProfile owner() { return owner; }
    void belongTo(NewProfile next) { owner = next; }
    boolean share(Reach asked, boolean commands, int at) { reach = asked; port = at; return isOpen = true; }
  }
  static class OldServer extends Server {
    OldServer() { super(new OldPeople()); }
    String ownerName() { return "Ana"; }
    boolean share(Mode asked, boolean commands, int at) { reach = asked; port = at; return isOpen = true; }
  }
  static class Account {
    private final String id = ids();
    private static String ids() { return ACCOUNT_ID; }
  }
  static class Client implements Executor {
    static volatile Client running;
    final Server server;
    final Account account = new Account();
    volatile Object me;
    Client(Server server) { this.server = server; }
    static Client current() { return running; }
    Server hosted() { return server; }
    Account account() { return account; }
    @Override public void execute(Runnable task) { task.run(); }
  }

  private static String nameOf(Object profile) {
    return profile instanceof NewProfile newer ? newer.name() : ((OldProfile) profile).getName();
  }

  private static final Map<String, String> TYPES = Map.of("Minecraft", "Client", "Component", "Words");
  /** Each part, then whose it is, what it is called there and what it takes. */
  private static final String PARTS = "getInstance Client#current() getSingleplayerServer Client#hosted() player Client#me getUser Client#account() uuid Account#id"
      + " isRunning Server#lives() isShutdown Server#hasEnded() getWorldData Server#world() getLevelName World#title() getPlayerList Server#people()"
      + " getPlayerByName People#named(java.lang.String) setUsesAuthentication Server#askAccounts(boolean) isPublished Server#isShared() halt Server#end(boolean)"
      + " getGameProfile Person#about() connection Person#door disconnect Door#end(OtherGameTest$Words) literal Words#written(java.lang.String)"
      + " isOp NewPeople#rules(OtherGameTest$PersonId)|OldPeople#rules(OtherGameTest$OldProfile) op NewPeople#promote(OtherGameTest$PersonId)|OldPeople#promote(OtherGameTest$OldProfile)"
      + " getSingleplayerProfile NewServer#owner() setSingleplayerProfile NewServer#belongTo(OtherGameTest$NewProfile) getSingleplayerName OldServer#ownerName()"
      + " publishServer NewServer#share(OtherGameTest$Reach,boolean,int)|OldServer#share(OtherGameTest$Mode,boolean,int) maxPlayers People#most running Server#none";

  private static String lesson() {
    StringBuilder line = new StringBuilder("names");
    String[] words = PARTS.split(" ");
    for (int index = 0; index < words.length; index += 2) line.append('\t').append(words[index]).append('=').append(words[index + 1].replaceAll("(^|\\|)", "$1OtherGameTest\\$"));
    TYPES.forEach((asked, name) -> line.append('\t').append(asked).append("=:OtherGameTest$").append(name));
    return line.toString();
  }

  private static void until(java.util.function.BooleanSupplier isDone, String what) throws Exception {
    long limit = System.currentTimeMillis() + WAIT_MILLISECONDS;
    while (!isDone.getAsBoolean()) {
      assert System.currentTimeMillis() < limit : what;
      Thread.sleep(10);
    }
  }

  private static UUID nickId() {
    return UUID.nameUUIDFromBytes("OfflinePlayer:Ana".getBytes(StandardCharsets.UTF_8));
  }

  private interface Join { Object profile() throws Exception; }

  private static void play(Server server, java.util.function.BooleanSupplier isReadyToJoin, Join join) throws Exception {
    Client game = new Client(server);
    Client.running = game;
    Instrumentation classes = (Instrumentation) Proxy.newProxyInstance(OtherGameTest.class.getClassLoader(), new Class<?>[] {Instrumentation.class},
        (proxy, method, args) -> method.getName().equals("getAllLoadedClasses") ? new Class<?>[] {String.class, Client.class} : null);
    try (ServerSocket app = new ServerSocket(0)) {
      GlubLanAgent.agentmain(app.getLocalPort() + ";segredo;", classes);
      try (Socket socket = app.accept()) {
        BufferedReader in = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
        PrintStream out = new PrintStream(socket.getOutputStream(), true, "UTF-8");
        assert in.readLine().equals("segredo");
        assert in.readLine().startsWith("game\t");
        out.println(lesson());
        out.println("config\tMundo\tfalse\t\t25570\ttrue\t20\t\t\tfalse\t");
        until(isReadyToJoin, "The nick is set before the host is let in");
        Person host = new Person(join.profile());
        server.people.online.add(host);
        game.me = host;
        assert in.readLine().equals("open");
        assert server.port == 25570 && !server.asksAccounts && server.people.most == 20;
        assert server.people.operators.size() == 1;
        assert game.account.id.equals(ACCOUNT_ID) : "The account is given back";
        Person friend = new Person(server instanceof NewServer ? new NewProfile(UUID.randomUUID(), "Bia") : new OldProfile(UUID.randomUUID(), "Bia"));
        server.people.online.add(friend);
        out.println("watch-load");
        out.println("op Bia");
        out.println("kick Bia tchau mesmo");
        until(() -> "tchau mesmo".equals(friend.door.goodbye), "Goodbye");
        assert server.people.operators.size() == 2;
        out.println("stop");
        until(() -> server.isOver, "Closed by the app");
      }
    } finally {
      server.thread.shutdown();
      assert server.thread.awaitTermination(WAIT_MILLISECONDS, TimeUnit.MILLISECONDS);
    }
  }

  public static void main(String[] args) throws Exception {
    NewServer newer = new NewServer();
    play(newer, () -> newer.owner.id().equals(nickId()), () -> newer.owner);
    assert newer.reach == Reach.LAN;
    assert newer.owner.properties().skin().equals("azul");

    OldServer older = new OldServer();
    play(older, () -> !accountId().equals(ACCOUNT_ID),
        () -> new OldProfile(UUID.fromString(accountId().replaceFirst("(\\w{8})(\\w{4})(\\w{4})(\\w{4})(\\w{12})", "$1-$2-$3-$4-$5")), "Ana"));
    assert older.reach == null : "The game mode of the visitors stays as the world has it";
  }

  private static String accountId() {
    return Client.running.account.id;
  }
}
