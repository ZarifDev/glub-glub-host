import java.lang.reflect.Field;
import java.lang.reflect.Method;

/** Reads the game's combat state on the server thread, without subscribing to mod events. */
final class LanCombat {
  private static final int COMBAT_TICKS = 200;
  private final Field age;
  private final Method attacked, injured, usingItem;

  LanCombat(ClassLoader loader) throws Exception {
    Class<?> entity = Class.forName("net.minecraft.world.entity.Entity", false, loader);
    Class<?> living = Class.forName("net.minecraft.world.entity.LivingEntity", false, loader);
    GlubLanAgent.open(entity);
    age = entity.getDeclaredField("f_19797_");
    age.setAccessible(true);
    attacked = living.getDeclaredMethod("m_21215_");
    injured = living.getDeclaredMethod("m_21213_");
    usingItem = living.getDeclaredMethod("m_6117_");
    attacked.setAccessible(true);
    injured.setAccessible(true);
    usingItem.setAccessible(true);
  }

  boolean active(Iterable<?> players) throws Exception {
    for (Object player : players) {
      if ((Boolean) usingItem.invoke(player)) return true;
      int now = age.getInt(player);
      if (recent(now, (Integer) attacked.invoke(player)) || recent(now, (Integer) injured.invoke(player))) return true;
    }
    return false;
  }

  static boolean recent(int now, int event) {
    return event > 0 && now >= event && now - event < COMBAT_TICKS;
  }
}
