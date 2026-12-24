import java.nio.charset.StandardCharsets;
import java.util.UUID;

/** Who a world opened in the player's own game belongs to: a profile, and before Minecraft 1.19 only a name. */
final class WorldOwner {
  private WorldOwner() {}

  static Object of(Object server) throws Exception {
    return Game.call(server, hasProfile(server) ? "getSingleplayerProfile" : "getSingleplayerName");
  }

  static void set(Object server, Object owner) throws Exception {
    Game.call(server, hasProfile(server) ? "setSingleplayerProfile" : "setSingleplayerName", owner);
  }

  static boolean hasProfile(Object server) {
    return Game.hasMethod(server, "setSingleplayerProfile");
  }

  static String nameOf(Object owner) throws Exception {
    return owner == null || owner instanceof String ? (String) owner : (String) part(owner, "getName", "name");
  }

  static UUID idOf(Object profile) throws Exception {
    return (UUID) part(profile, "getId", "id");
  }

  /** Newer games turned the profile into a record. */
  static Object part(Object profile, String getter, String recordName) throws Exception {
    return Game.call(profile, Game.hasMethod(profile, getter) ? getter : recordName);
  }

  /** Who a player is in a world that asks for no account. */
  static UUID nickId(String nick) {
    return UUID.nameUUIDFromBytes(("OfflinePlayer:" + nick).getBytes(StandardCharsets.UTF_8));
  }

  /** The same person under the identity of their nick, with their skin. */
  static Object asNick(Object profile) throws Exception {
    String name = nameOf(profile);
    Object properties = part(profile, "getProperties", "properties");
    Class<?> type = profile.getClass();
    try {
      // Where a profile no longer changes once made.
      return type.getConstructor(UUID.class, String.class, properties.getClass()).newInstance(nickId(name), name, properties);
    } catch (NoSuchMethodException older) {
      Object nick = type.getConstructor(UUID.class, String.class).newInstance(nickId(name), name);
      Game.call(Game.call(nick, "getProperties"), "putAll", properties);
      return nick;
    }
  }
}
