import com.sun.tools.attach.AgentLoadException;
import com.sun.tools.attach.VirtualMachine;

/** Attach pid agentJar agentArgs: run with the game's own Java, which has what attaching needs. */
public class Attach {
  /** What an older Java answers when all went well, which a newer one takes for a failure. */
  private static final String WENT_WELL = "0";

  public static void main(String[] args) throws Exception {
    VirtualMachine game = VirtualMachine.attach(args[0]);
    try {
      load(game, args[1], args[1] + "|" + args[2]);
    } finally {
      game.detach();
    }
  }

  private static void load(VirtualMachine game, String jar, String args) throws Exception {
    try {
      game.loadAgent(jar, args);
    } catch (AgentLoadException answer) {
      if (!WENT_WELL.equals(answer.getMessage())) throw answer;
    }
  }
}
