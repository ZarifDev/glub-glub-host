import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/** Puts the question at the start of methods of every shape, and has Java check and run what comes out. */
public class GameHooksTest {
  private static final String DESK = "glub.glub.hooks";

  public static class Played {
    public final List<String> done = new ArrayList<>();
    public void leave(String screen, long time, boolean isQuick) { done.add(screen + time + isQuick); }
    public int limit() { return 8; }
    public boolean isAllowed(double height) { return height > 1; }
    public static String title(int number) { return "game " + number; }
    /** Starts with a place its own code comes back to. */
    public int countDown(int left) {
      while (left > 0) left--;
      return left;
    }
  }

  private static Class<?> hooked() throws Exception {
    String file = Played.class.getName() + ".class";
    byte[] code;
    try (InputStream in = GameHooksTest.class.getResourceAsStream(file)) {
      code = in.readAllBytes();
    }
    Map<String, String> places = new HashMap<>(Map.of("leave(Ljava/lang/String;JZ)V", "leave", "limit()I", "limit", "isAllowed(D)Z", "isAllowed",
        "title(I)Ljava/lang/String;", "title", "countDown(I)I", "countDown"));
    byte[] changed = GameHooks.insertInto(code, places);
    return new ClassLoader(GameHooksTest.class.getClassLoader()) {
      Class<?> define() { return defineClass(Played.class.getName(), changed, 0, changed.length); }
    }.define();
  }

  public static void main(String[] args) throws Exception {
    Class<?> type = hooked();
    Object played = type.getConstructor().newInstance();
    List<Object[]> asked = new ArrayList<>();
    Map<String, Object> answers = new HashMap<>();

    leave(type, played);
    assert type.getField("done").get(played).toString().equals("[menu5true]") : "With nobody to ask the game goes on";

    System.getProperties().put(DESK, (Function<Object[], Object>) (call) -> {
      asked.add(call);
      return answers.get((String) call[0]);
    });
    leave(type, played);
    assert asked.get(0)[1] == played && asked.get(0)[2].equals("menu") && asked.get(0)[3].equals(5L) && asked.get(0)[4].equals(true);
    assert type.getMethod("limit").invoke(played).equals(8) && type.getMethod("title", int.class).invoke(null, 2).equals("game 2");
    assert type.getMethod("countDown", int.class).invoke(played, 3).equals(0);

    answers.putAll(Map.of("leave", true, "limit", 20, "isAllowed", true, "title", "agent"));
    leave(type, played);
    assert type.getField("done").get(played).toString().equals("[menu5true, menu5true]") : "Answered, it does not run";
    assert type.getMethod("limit").invoke(played).equals(20) && type.getMethod("title", int.class).invoke(null, 2).equals("agent");
    assert type.getMethod("isAllowed", double.class).invoke(played, 0.5).equals(true);
    System.getProperties().remove(DESK);
  }

  private static void leave(Class<?> type, Object played) throws Exception {
    type.getMethod("leave", String.class, long.class, boolean.class).invoke(played, "menu", 5L, true);
  }
}
