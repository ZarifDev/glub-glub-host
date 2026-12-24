import java.lang.reflect.Field;
import java.lang.reflect.Method;

/** A value read all the time, that some versions keep in the open and others only answer when asked. */
final class GamePart {
  private final Method method;
  private final Field field;

  GamePart(Class<?> owner, String name) throws Exception {
    field = Game.findMethod(owner, name) == null ? Game.find(owner, name) : null;
    method = field == null ? Game.method(owner, name) : null;
  }

  Object of(Object target) throws Exception {
    return field == null ? method.invoke(target) : field.get(target);
  }
}
