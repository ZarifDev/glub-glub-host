import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Answers the multiplayer list for a world nobody opened yet, so it shows as any server that is up. Only this PC
 * reaches it, and it leaves the port to the world as soon as that one opens.
 */
final class LanListing {
  private static final String OTHER_GAME = "{\"text\":\"O mundo está no outro Minecraft aberto\"}";
  private static final Pattern FORGE_MARK = Pattern.compile("\0FML(\\d+)\0");
  private static final int FIRST_PACKET = 0;
  private static final int PING_PACKET = 1;
  private static final int STATUS_WANTED = 1;
  private static final int MAX_PACKET_BYTES = 4096;
  private static final int SILENCE_MILLISECONDS = 10_000;

  private static final String THIS_PC = "localhost";

  private static final List<ServerSocket> doors = new ArrayList<>();
  private static final Set<Socket> visitors = new HashSet<>();

  private LanListing() {}

  static synchronized void open(int port, String worldName, int playerLimit) throws IOException {
    close();
    try {
      // Whether the game tries the old or the new kind of address first depends on its Java and on how it was started.
      for (InetAddress address : InetAddress.getAllByName(THIS_PC)) doors.add(new ServerSocket(port, 0, address));
    } catch (IOException taken) {
      close();
      throw taken;
    }
    for (ServerSocket door : doors) start(() -> accept(door, worldName, playerLimit));
  }

  static synchronized void close() throws IOException {
    for (ServerSocket door : doors) door.close();
    doors.clear();
    // Windows keeps the port taken for as long as one of them is still connected.
    for (Socket visitor : visitors) visitor.close();
    visitors.clear();
  }

  private static synchronized void welcome(ServerSocket door, Socket visitor) throws IOException {
    if (doors.contains(door)) visitors.add(visitor);
    else visitor.close();
  }

  private static synchronized void forget(Socket visitor) {
    visitors.remove(visitor);
  }

  private static void accept(ServerSocket door, String worldName, int playerLimit) {
    try {
      while (true) {
        Socket visitor = door.accept();
        welcome(door, visitor);
        start(() -> answer(visitor, worldName, playerLimit));
      }
    } catch (IOException closed) {
      // To give the port to the world.
    }
  }

  private static void start(Runnable task) {
    Thread thread = new Thread(task, "glub-glub-lan-listing");
    thread.setDaemon(true);
    thread.start();
  }

  private static void answer(Socket visitor, String worldName, int playerLimit) {
    try (Socket closing = visitor) {
      visitor.setSoTimeout(SILENCE_MILLISECONDS);
      DataInputStream in = new DataInputStream(visitor.getInputStream());
      DataOutputStream out = new DataOutputStream(visitor.getOutputStream());
      byte[] greeting = readPacket(in);
      if (greeting[greeting.length - 1] != STATUS_WANTED) {
        writePacket(out, FIRST_PACKET, text(OTHER_GAME));
        return;
      }
      while (true) {
        byte[] packet = readPacket(in);
        if (packet[0] == FIRST_PACKET) writePacket(out, FIRST_PACKET, text(describe(greeting, worldName, playerLimit)));
        else if (packet[0] == PING_PACKET) writePacket(out, PING_PACKET, Arrays.copyOfRange(packet, 1, packet.length));
      }
    } catch (IOException gone) {
      // The list got what it wanted and left.
    } finally {
      forget(visitor);
    }
  }

  /** Says it is of the version of whoever asks, which is the game that would open it. */
  static String describe(byte[] greeting, String worldName, int playerLimit) throws IOException {
    DataInputStream asked = new DataInputStream(new ByteArrayInputStream(greeting, 1, greeting.length - 1));
    int version = readSize(asked);
    byte[] host = new byte[readSize(asked)];
    asked.readFully(host);
    // A game of Forge leaves its mark after the address, and only takes for its own a server that answers with one.
    Matcher forge = FORGE_MARK.matcher(new String(host, StandardCharsets.UTF_8));
    String mods = forge.find() ? ",\"forgeData\":{\"channels\":[],\"mods\":[],\"truncated\":false,\"fmlNetworkVersion\":" + forge.group(1) + "}" : "";
    return "{\"version\":{\"name\":\"\",\"protocol\":" + version + "},\"players\":{\"max\":" + playerLimit + ",\"online\":0},\"description\":{\"text\":" + quoted(worldName) + "}" + mods + "}";
  }

  private static String quoted(String words) {
    StringBuilder quoted = new StringBuilder("\"");
    for (char letter : words.toCharArray()) {
      if (letter == '"' || letter == '\\') quoted.append('\\').append(letter);
      else if (letter < ' ') quoted.append(String.format("\\u%04x", (int) letter));
      else quoted.append(letter);
    }
    return quoted.append('"').toString();
  }

  private static byte[] readPacket(DataInputStream in) throws IOException {
    int length = readSize(in);
    if (length < 1 || length > MAX_PACKET_BYTES) throw new EOFException();
    byte[] packet = new byte[length];
    in.readFully(packet);
    return packet;
  }

  private static void writePacket(DataOutputStream out, int kind, byte[] content) throws IOException {
    ByteArrayOutputStream packet = new ByteArrayOutputStream();
    writeSize(packet, content.length + 1);
    packet.write(kind);
    packet.write(content);
    packet.writeTo(out);
    out.flush();
  }

  private static byte[] text(String words) throws IOException {
    byte[] content = words.getBytes(StandardCharsets.UTF_8);
    ByteArrayOutputStream sized = new ByteArrayOutputStream();
    writeSize(sized, content.length);
    sized.write(content);
    return sized.toByteArray();
  }

  /** Seven bits at a time, lowest first, as every size in the game's protocol. */
  private static int readSize(DataInputStream in) throws IOException {
    int size = 0;
    for (int shift = 0; shift < Integer.SIZE; shift += 7) {
      int part = in.readUnsignedByte();
      size |= (part & 0x7f) << shift;
      if (part < 0x80) return size;
    }
    throw new EOFException();
  }

  private static void writeSize(ByteArrayOutputStream out, int size) {
    int rest = size;
    for (; rest >= 0x80; rest >>>= 7) out.write(rest & 0x7f | 0x80);
    out.write(rest);
  }
}
