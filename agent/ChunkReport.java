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
  private final StallTimeline timeline = new StallTimeline();
  private final ChunkThroughput throughput = new ChunkThroughput();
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

  private static Object field(RecordedEvent event, String name) {
    return event.hasField(name) ? event.getValue(name) : null;
  }

  private static String stageName(RecordedEvent event) {
    // Minecraft exposes targetStatus as @Name("status") in the recording.
    if (field(event, "status") instanceof String status) return status;
    if (field(event, "targetStatus") instanceof String target) return target;
    return "Etapa desconhecida";
  }

  private void accept(RecordedEvent event) {
    switch (event.getEventType().getName()) {
      case "minecraft.ChunkGeneration" -> {
        String stage = stageName(event);
        String level = field(event, "level") instanceof String dimension ? dimension : "";
        throughput.accept(level, stage, field(event, "chunkPosX"), field(event, "chunkPosZ"), event.getEndTime().getEpochSecond());
        double millis = event.getDuration().toNanos() / NANOS_PER_MS;
        stages.computeIfAbsent(level + " " + stage, key -> new Times()).add(event, millis);
        timeline.generation(event, stage, millis);
      }
      case "minecraft.ServerTickTime" -> {
        if (!event.hasField("averageTickDuration")) return;
        double millis = event.getDuration("averageTickDuration").toNanos() / NANOS_PER_MS;
        ticks.add(event, millis);
        timeline.tick(event, millis);
      }
      case "jdk.JavaMonitorEnter", "jdk.JavaMonitorWait", "jdk.ThreadPark" -> timeline.waiting(event);
      case "jdk.GCPhasePause" -> {
        double millis = event.getDuration().toNanos() / NANOS_PER_MS;
        pauses.add(event, millis);
        timeline.pause(event, millis);
      }
      case "jdk.DataLoss" -> throughput.noteDataLoss();
      case "jdk.CPULoad" -> {
        throughput.sampleCpuAt(event.getStartTime().getEpochSecond());
        float cpu = event.getFloat("machineTotal");
        timeline.cpu(event, cpu);
        cpuSum += cpu;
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

  private void write(PrintWriter out, int seconds) {
    out.println("Etapa | eventos | média (ms) | máximo (ms) | início do máximo (UTC)");
    if (stages.isEmpty()) out.println("Sem eventos de geração. Pode faltar suporte no jogo ou o terreno já existia.");
    stages.forEach((stage, times) -> times.print(out, stage));
    ticks.print(out, "Médias de tick do servidor");
    pauses.print(out, "Pausas de GC a partir de 1 ms");
    if (cpuSamples > 0) out.printf(Locale.ROOT, "CPU média do computador %.1f%%%n", 100 * cpuSum / cpuSamples);
    throughput.write(out, seconds);
    timeline.write(out);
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
      report.write(out, Integer.parseInt(args[2]));
      if (out.checkError()) throw new IOException("Falha ao gravar o resumo");
    }
  }
}
