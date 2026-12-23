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
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Answers the multiplayer list for a world nobody opened yet, so it shows as any server that is up. Only this PC
 * reaches it, and it leaves the port to the world as soon as that one opens.
 */
final class LanListing {
  private static final String PACKETS = "net.minecraft.network.protocol.status.";
  private static final String OTHER_GAME = "{\"text\":\"O mundo está no outro Minecraft aberto\"}";
  /** What the game itself allows in a world opened to LAN. */
  private static final int MAX_PLAYERS = 8;
  private static final int FIRST_PACKET = 0;
  private static final int PING_PACKET = 1;
  private static final int STATUS_WANTED = 1;
  private static final int MAX_PACKET_BYTES = 4096;
  private static final int SILENCE_MILLISECONDS = 10_000;

  private static final String THIS_PC = "localhost";

  private static final List<ServerSocket> doors = new ArrayList<>();
  private static final Set<Socket> visitors = new HashSet<>();

  private LanListing() {}

  /** On the game's thread: the answer comes from the game and its mods, as the one of a real server would. */
  static byte[] describe(ClassLoader loader, String worldName) throws Exception {
    Object players = construct(loader, PACKETS + "ServerStatus$Players", MAX_PLAYERS, 0, Collections.emptyList());
    Object version = GlubLanAgent.call(Class.forName(PACKETS + "ServerStatus$Version", false, loader), "m_272202_");
    Object mods = construct(loader, "net.minecraftforge.network.ServerStatusPing");
    Object status = construct(loader, PACKETS + "ServerStatus", LanStay.message(loader, worldName), Optional.of(players), Optional.of(version), Optional.empty(), false, Optional.of(mods));
    Object bytes = GlubLanAgent.call(Class.forName("io.netty.buffer.Unpooled", false, loader), "buffer");
    Object buffer = construct(loader, "net.minecraft.network.FriendlyByteBuf", bytes);
    GlubLanAgent.call(construct(loader, PACKETS + "ClientboundStatusResponsePacket", status), "m_5779_", buffer);
    byte[] answer = new byte[(Integer) GlubLanAgent.call(buffer, "readableBytes")];
    GlubLanAgent.call(buffer, "readBytes", (Object) answer);
    return answer;
  }

  private static Object construct(ClassLoader loader, String name, Object... args) throws Exception {
    return LanStay.construct(loader, name, args);
  }

  static synchronized void open(int port, byte[] status) throws IOException {
    close();
    try {
      // Whether the game tries the old or the new kind of address first depends on its Java and on how it was started.
      for (InetAddress address : InetAddress.getAllByName(THIS_PC)) doors.add(new ServerSocket(port, 0, address));
    } catch (IOException taken) {
      close();
      throw taken;
    }
    for (ServerSocket door : doors) start(() -> accept(door, status));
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

  private static void accept(ServerSocket door, byte[] status) {
    try {
      while (true) {
        Socket visitor = door.accept();
        welcome(door, visitor);
        start(() -> answer(visitor, status));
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

  private static void answer(Socket visitor, byte[] status) {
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
        if (packet[0] == FIRST_PACKET) writePacket(out, FIRST_PACKET, status);
        else if (packet[0] == PING_PACKET) writePacket(out, PING_PACKET, Arrays.copyOfRange(packet, 1, packet.length));
      }
    } catch (IOException gone) {
      // The list got what it wanted and left.
    } finally {
      forget(visitor);
    }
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
