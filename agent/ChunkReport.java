import java.io.IOException;
import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import jdk.jfr.consumer.RecordedEvent;
import jdk.jfr.consumer.RecordingFile;

/** Read offline, outside the game's JVM. Overlapping stages must not be counted as elapsed time. */
public final class ChunkReport {
  private static final int TOP_METHODS = 10;
  private static final double NANOS_PER_MS = 1_000_000;
  private final Map<String, Times> stages = new TreeMap<>();
  private final Map<String, Map<String, Integer>> methods = new TreeMap<>();
  private final Times pauses = new Times();
  private final Times ticks = new Times();
  private double cpuSum;
  private long cpuSamples;

  private static final class Times {
    long count;
    double sum, peak;
    java.time.Instant at;

    void add(RecordedEvent event, double millis) {
      count++;
      sum += millis;
      if (at == null || millis > peak) {
        peak = millis;
        at = event.getStartTime();
      }
    }

    void print(PrintWriter out, String label) {
      if (count > 0) out.printf(Locale.ROOT, "%s | %d | %.3f | %.3f | %s%n", label, count, sum / count, peak, at);
    }
  }

  private static String stageName(RecordedEvent event) {
    // Minecraft exposes targetStatus as @Name("status") in the recording.
    if (event.hasField("status")) return event.getString("status");
    if (event.hasField("targetStatus")) return event.getString("targetStatus");
    return "Etapa desconhecida";
  }

  private void accept(RecordedEvent event) {
    switch (event.getEventType().getName()) {
      case "minecraft.ChunkGeneration" -> {
        String stage = stageName(event);
        String level = event.hasField("level") ? event.getString("level") : "";
        stages.computeIfAbsent(level + " " + stage, key -> new Times()).add(event, event.getDuration().toNanos() / NANOS_PER_MS);
      }
      case "minecraft.ServerTickTime" -> {
        if (event.hasField("averageTickDuration")) ticks.add(event, event.getDuration("averageTickDuration").toNanos() / NANOS_PER_MS);
      }
      case "jdk.GCPhasePause" -> pauses.add(event, event.getDuration().toNanos() / NANOS_PER_MS);
      case "jdk.CPULoad" -> {
        cpuSum += event.getFloat("machineTotal");
        cpuSamples++;
      }
      case "jdk.ExecutionSample" -> {
        var stack = event.getStackTrace();
        if (stack == null || stack.getFrames().isEmpty()) return;
        var method = stack.getFrames().get(0).getMethod();
        if (method == null) return;
        var thread = event.getThread("sampledThread");
        String name = thread == null ? "" : thread.getJavaName();
        String group = "Server thread".equals(name) ? "Servidor" : "Render thread".equals(name) ? "Renderização" : "Outras threads";
        methods.computeIfAbsent(group, key -> new HashMap<>()).merge(method.getType().getName() + "." + method.getName(), 1, Integer::sum);
      }
    }
  }

  private void write(PrintWriter out) {
    out.println("Etapa | eventos | média (ms) | máximo (ms) | início do máximo (UTC)");
    if (stages.isEmpty()) out.println("Sem eventos de geração. Pode faltar suporte no jogo ou o terreno já existia.");
    stages.forEach((stage, times) -> times.print(out, stage));
    ticks.print(out, "Médias de tick do servidor");
    pauses.print(out, "Pausas de GC a partir de 1 ms");
    if (cpuSamples > 0) out.printf(Locale.ROOT, "CPU média do computador %.1f%%%n", 100 * cpuSum / cpuSamples);
    out.println("Etapas podem se sobrepor. Eventos não equivalem a chunks completos.");
    out.println("Métodos no topo das amostras da JVM, incluindo o cliente na LAN");
    methods.forEach((group, samples) -> {
      out.println(group);
      samples.entrySet().stream().sorted(Map.Entry.comparingByValue(Comparator.reverseOrder())).limit(TOP_METHODS)
          .forEach(entry -> out.println(entry.getValue() + " " + entry.getKey()));
    });
  }

  public static void main(String[] args) throws IOException {
    ChunkReport report = new ChunkReport();
    try (RecordingFile recording = new RecordingFile(Path.of(args[0]))) {
      while (recording.hasMoreEvents()) report.accept(recording.readEvent());
    }
    try (PrintWriter out = new PrintWriter(Files.newBufferedWriter(Path.of(args[1]), StandardCharsets.UTF_8))) {
      report.write(out);
      if (out.checkError()) throw new IOException("Falha ao gravar o resumo");
    }
  }
}
