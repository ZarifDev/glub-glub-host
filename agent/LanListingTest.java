import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.net.ConnectException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;

/** The multiplayer list, asking as the game does. */
public class LanListingTest {
  private static final int STATUS_WANTED = 1;
  private static final int LOGIN_WANTED = 2;

  private static byte[] read(DataInputStream in) throws IOException {
    int length = in.readUnsignedByte();
    if (length >= 0x80) length = length & 0x7f | in.readUnsignedByte() << 7;
    byte[] packet = new byte[length];
    in.readFully(packet);
    return packet;
  }

  private static void send(DataOutputStream out, byte... packet) throws IOException {
    out.write(packet.length);
    out.write(packet);
  }

  private static Socket visit(int port, int wanted) throws IOException {
    Socket socket = new Socket(InetAddress.getLoopbackAddress(), port);
    socket.setSoTimeout(5_000);
    // Version 763, address "a", the port and what comes next.
    send(new DataOutputStream(socket.getOutputStream()), (byte) 0, (byte) 0xfb, (byte) 0x05, (byte) 1, (byte) 'a', (byte) 0x63, (byte) 0xdd, (byte) wanted);
    return socket;
  }

  public static void main(String[] args) throws Exception {
    byte[] forge = "\0\1\7a\0FML3\0".getBytes(StandardCharsets.UTF_8);
    assert LanListing.describe(forge, "a", 8).contains("\"fmlNetworkVersion\":3") : "A game of Forge only trusts its own";
    int port;
    try (ServerSocket free = new ServerSocket(0)) {
      port = free.getLocalPort();
    }
    LanListing.open(port, "Mundo da \"Ana\"", 20);
    for (InetAddress address : InetAddress.getAllByName("localhost")) new Socket(address, port).close();
    // Someone who never says anything does not keep the others waiting.
    Socket silent = new Socket(InetAddress.getLoopbackAddress(), port);
    try (Socket list = visit(port, STATUS_WANTED)) {
      DataInputStream in = new DataInputStream(list.getInputStream());
      DataOutputStream out = new DataOutputStream(list.getOutputStream());
      send(out, (byte) 0);
      byte[] status = read(in);
      assert status[0] == 0 && new String(status, StandardCharsets.UTF_8).endsWith(
          "{\"version\":{\"name\":\"\",\"protocol\":763},\"players\":{\"max\":20,\"online\":0},\"description\":{\"text\":\"Mundo da \\\"Ana\\\"\"}}");
      send(out, (byte) 1, (byte) 9, (byte) 8, (byte) 7, (byte) 6, (byte) 5, (byte) 4, (byte) 3, (byte) 2);
      byte[] pong = read(in);
      assert pong[0] == 1 && pong[1] == 9 && pong[8] == 2 : "The game measures the delay with it";
    }
    try (Socket player = visit(port, LOGIN_WANTED)) {
      byte[] refusal = read(new DataInputStream(player.getInputStream()));
      assert refusal[0] == 0 && new String(refusal, StandardCharsets.UTF_8).contains("O mundo está no outro Minecraft aberto");
    }
    LanListing.open(port, "Mundo da \"Ana\"", 20);
    Socket idle = visit(port, STATUS_WANTED);
    LanListing.close();
    idle.close();
    // At once, and on every address: the world is opened right after.
    new ServerSocket(port).close();
    try {
      visit(port, STATUS_WANTED).close();
      assert false : "Nothing answers any more";
    } catch (ConnectException gone) {
      LanListing.close();
    }
    silent.close();
  }
}
