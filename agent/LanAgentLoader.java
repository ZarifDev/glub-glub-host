/** Apart from the game without a loader, whose classes have no package and let nobody else in. */
package glub;

import java.io.File;
import java.lang.instrument.Instrumentation;
import java.net.URL;
import java.net.URLClassLoader;
import java.util.HashMap;
import java.util.Map;

/**
 * Where the agent enters the game. A game keeps the first class it loads under each name, so an updated agent would
 * run the code of the one before it: each version is loaded apart. This class is the one that never gets replaced.
 *
 * <p>args: "agentJar|agentArgs".
 */
public class LanAgentLoader {
  private static final String AGENT = "GlubLanAgent";
  private static final Map<String, Class<?>> versions = new HashMap<>();

  private LanAgentLoader() {}

  public static synchronized void agentmain(String args, Instrumentation instrumentation) throws Exception {
    int separator = args.indexOf('|');
    String jar = args.substring(0, separator);
    Class<?> agent = versions.get(jar);
    if (agent == null) {
      // Above the class path, where another version may be.
      ClassLoader parent = ClassLoader.getSystemClassLoader().getParent();
      agent = new URLClassLoader(new URL[] {new File(jar).toURI().toURL()}, parent).loadClass(AGENT);
      versions.put(jar, agent);
    }
    agent.getMethod("agentmain", String.class, Instrumentation.class).invoke(null, args.substring(separator + 1), instrumentation);
  }
}
