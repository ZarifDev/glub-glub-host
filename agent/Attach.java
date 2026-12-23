import com.sun.tools.attach.VirtualMachine;

/** Attach pid agentJar agentArgs: run with the game's own Java, which has what attaching needs. */
public class Attach {
  public static void main(String[] args) throws Exception {
    VirtualMachine game = VirtualMachine.attach(args[0]);
    try {
      game.loadAgent(args[1], args[1] + "|" + args[2]);
    } finally {
      game.detach();
    }
  }
}
