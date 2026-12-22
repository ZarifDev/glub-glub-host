package net.minecraftforge.eventbus.api;

import java.util.HashMap;
import java.util.Map;
import net.minecraftforge.eventbus.ListenerList;

public class EventListenerHelper {
  private static final Map<Class<?>, ListenerList> lists = new HashMap<>();

  public static ListenerList getListenerList(Class<?> event) {
    return lists.computeIfAbsent(event, (key) -> new ListenerList());
  }
}
