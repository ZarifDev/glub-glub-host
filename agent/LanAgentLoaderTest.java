import glub.LanAgentLoader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Stream;
import javax.tools.ToolProvider;

/** The app updated with the game still open. */
public class LanAgentLoaderTest {
  private static final String HEARD = "glub.heard";
  private static final String SOURCE = "public class GlubLanAgent { static int calls;"
      + " public static void agentmain(String args, java.lang.instrument.Instrumentation game) {"
      + " System.setProperty(\"" + HEARD + "\", \"%s \" + args + \" \" + ++calls); } }";

  private static Path version(Path root, String name) throws Exception {
    Path folder = Files.createDirectories(root.resolve(name));
    Path source = Files.writeString(folder.resolve("GlubLanAgent.java"), SOURCE.formatted(name));
    assert ToolProvider.getSystemJavaCompiler().run(null, null, null, "-d", folder.toString(), source.toString()) == 0;
    return folder;
  }

  private static String load(Path version) throws Exception {
    LanAgentLoader.agentmain(version + "|7;token;C:\\jogo", null);
    return System.getProperty(HEARD);
  }

  public static void main(String[] args) throws Exception {
    Path root = Files.createTempDirectory("glub-agent-");
    try {
      Path first = version(root, "first");
      Path second = version(root, "second");
      assert load(first).equals("first 7;token;C:\\jogo 1");
      assert load(first).equals("first 7;token;C:\\jogo 2") : "The same version goes on from where it was";
      assert load(second).equals("second 7;token;C:\\jogo 1") : "Neither the one before nor the one on the class path";
    } finally {
      try (Stream<Path> files = Files.walk(root)) {
        files.sorted(java.util.Comparator.reverseOrder()).forEach((file) -> file.toFile().delete());
      }
    }
  }
}
