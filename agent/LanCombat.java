import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.concurrent.TimeUnit;

/** Reads the game's combat state on the server thread, without subscribing to mod events. */
final class LanCombat {
  private static final int COMBAT_TICKS = 200;
  private static final long CAST_RECOVERY = TimeUnit.SECONDS.toNanos(3);
  private final Field age, swinging;
  private final Method attacked, injured, usingItem;
  private long lastCast;
  private boolean hasCast;

  LanCombat(ClassLoader loader) throws Exception {
    Class<?> entity = Class.forName("net.minecraft.world.entity.Entity", false, loader);
    Class<?> living = Class.forName("net.minecraft.world.entity.LivingEntity", false, loader);
    GlubLanAgent.open(entity);
    age = entity.getDeclaredField("f_19797_");
    age.setAccessible(true);
    GlubLanAgent.open(living);
    swinging = living.getDeclaredField("f_20911_");
    swinging.setAccessible(true);
    attacked = living.getDeclaredMethod("m_21215_");
    injured = living.getDeclaredMethod("m_21213_");
    usingItem = living.getDeclaredMethod("m_6117_");
    attacked.setAccessible(true);
    injured.setAccessible(true);
    usingItem.setAccessible(true);
  }

  boolean active(Iterable<?> players) throws Exception {
    boolean fighting = false;
    for (Object player : players) {
      if (swinging.getBoolean(player) || (Boolean) usingItem.invoke(player)) {
        hasCast = true;
        lastCast = System.nanoTime();
        return true;
      }
      int now = age.getInt(player);
      fighting |= recent(now, (Integer) attacked.invoke(player)) || recent(now, (Integer) injured.invoke(player));
    }
    // A projectile can still be in flight after the player releases the item.
    return fighting || (hasCast && inFlight(System.nanoTime() - lastCast));
  }

  static boolean inFlight(long elapsed) {
    return elapsed >= 0 && elapsed < CAST_RECOVERY;
  }

  static boolean recent(int now, int event) {
    return event > 0 && now >= event && now - event < COMBAT_TICKS;
  }
}
