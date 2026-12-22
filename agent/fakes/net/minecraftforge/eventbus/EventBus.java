package net.minecraftforge.eventbus;

import net.minecraftforge.eventbus.api.EventListenerHelper;
import net.minecraftforge.eventbus.api.IEventListener;

/** Forge's, under the names the agent knows. */
public class EventBus {
  private static int buses;
  private final int busID = buses++;

  public void listen(Class<?> event, IEventListener listener) {
    ListenerList.OfBus list = EventListenerHelper.getListenerList(event).getInstance(busID);
    list.registered.add(listener);
    list.forceRebuild();
  }

  public boolean post(Object event) {
    for (IEventListener listener : EventListenerHelper.getListenerList(event.getClass()).getInstance(busID).getListeners()) listener.invoke(event);
    return false;
  }
}
