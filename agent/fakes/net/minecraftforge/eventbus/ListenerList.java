package net.minecraftforge.eventbus;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import net.minecraftforge.eventbus.api.IEventListener;

public class ListenerList {
  private final Map<Integer, OfBus> buses = new HashMap<>();

  protected OfBus getInstance(int busID) {
    return buses.computeIfAbsent(busID, (key) -> new OfBus());
  }

  static class OfBus {
    final List<IEventListener> registered = new ArrayList<>();
    private boolean rebuild = true;
    private final AtomicReference<IEventListener[]> listeners = new AtomicReference<>();

    public IEventListener[] getListeners() {
      if (rebuild) listeners.set(registered.toArray(new IEventListener[0]));
      rebuild = false;
      return listeners.get();
    }

    protected void forceRebuild() {
      rebuild = true;
    }
  }
}
