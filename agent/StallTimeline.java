import java.io.PrintWriter;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import jdk.jfr.consumer.RecordedEvent;

final class StallTimeline {
  private static final double NANOS_PER_MS = 1_000_000;
  private final Map<Long, Interval> intervals = new TreeMap<>();

  private static final class Interval {
    double tick = -1;
    double cpu = -1;
    double gc = -1;
    double generation = -1;
    String stage;
    final Map<String, RecordedEvent> waits = new TreeMap<>();
  }

  private Interval atStart(RecordedEvent event) {
    return intervals.computeIfAbsent(event.getStartTime().getEpochSecond(), key -> new Interval());
  }

  void generation(RecordedEvent event, String stage, double millis) {
    Interval interval = atStart(event);
    if (millis <= interval.generation) return;
    interval.generation = millis;
    interval.stage = stage;
  }

  void tick(RecordedEvent event, double millis) {
    Interval interval = atStart(event);
    interval.tick = Math.max(interval.tick, millis);
  }

  void cpu(RecordedEvent event, float fraction) {
    atStart(event).cpu = fraction * 100;
  }

  void pause(RecordedEvent event, double millis) {
    Interval interval = atStart(event);
    interval.gc = Math.max(interval.gc, millis);
  }

  void waiting(RecordedEvent event) {
    var thread = event.getThread();
    if (thread == null) return;
    String name = thread.getJavaName();
    if (!"Server thread".equals(name) && !"Render thread".equals(name)) return;
    var waits = atStart(event).waits;
    String key = name + " " + event.getEventType().getName();
    var previous = waits.get(key);
    if (previous == null || previous.getDuration().compareTo(event.getDuration()) < 0) waits.put(key, event);
  }

  private static String caller(RecordedEvent event) {
    var stack = event.getStackTrace();
    if (stack == null) return "";
    for (var frame : stack.getFrames()) {
      var method = frame.getMethod();
      if (method == null) continue;
      String owner = method.getType().getName();
      if (!owner.startsWith("java.") && !owner.startsWith("jdk.") && !owner.startsWith("sun.")) {
        return owner + "." + method.getName();
      }
    }
    return "";
  }

  private static String number(double value) {
    return value < 0 ? "-" : String.format(Locale.ROOT, "%.2f", value);
  }

  void write(PrintWriter out) {
    out.println();
    out.println("Linha do tempo da JVM por início do evento. Traço indica ausência de amostra.");
    out.println("UTC | média de tick (ms) | CPU do PC (%) | maior pausa GC (ms) | etapa mais longa (ms)");
    out.println("Esperas de 50 ms ou mais, maior por tipo e thread a cada segundo. Esperar pode ser normal.");
    intervals.forEach((second, interval) -> {
      String stage = interval.stage == null ? "-" : interval.stage + " " + number(interval.generation);
      out.printf("%s | %s | %s | %s | %s%n", Instant.ofEpochSecond(second), number(interval.tick), number(interval.cpu), number(interval.gc), stage);
      interval.waits.forEach((key, event) ->
        out.printf("  %s %s %s ms %s%n", event.getStartTime(), key, number(event.getDuration().toNanos() / NANOS_PER_MS), caller(event)));
    });
  }
}
