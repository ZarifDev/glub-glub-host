package net.minecraftforge.eventbus;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import net.minecraftforge.eventbus.api.IEventListener;

public class ListenerList {
  /** Older Forges keep the list inside a reference. */
  public static boolean isOlder;
  private final Map<Integer, OfBus> buses = new HashMap<>();

  protected OfBus getInstance(int busID) {
    return buses.computeIfAbsent(busID, (key) -> new OfBus());
  }

  static class OfBus {
    final List<IEventListener> registered = new ArrayList<>();
    private boolean rebuild = true;
    private Object listeners = isOlder ? new AtomicReference<IEventListener[]>() : null;

    @SuppressWarnings("unchecked")
    public IEventListener[] getListeners() {
      AtomicReference<IEventListener[]> reference = listeners instanceof AtomicReference ? (AtomicReference<IEventListener[]>) listeners : null;
      if (rebuild) {
        IEventListener[] all = registered.toArray(new IEventListener[0]);
        if (reference != null) reference.set(all);
        else listeners = all;
      }
      rebuild = false;
      return reference != null ? reference.get() : (IEventListener[]) listeners;
    }

    protected void forceRebuild() {
      rebuild = true;
    }
  }
}
