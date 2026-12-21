import java.io.PrintWriter;
import java.time.Instant;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;

/** Count first observed stage endings, even when the recording interleaves worker threads. */
final class ChunkThroughput {
  private static final int MAX_POSITIONS_PER_STAGE = 125_000;
  private static final int CPU_SAMPLE_SECONDS = 1;
  // The periodic CPU samples need not coincide with either end of the recording.
  private static final int EDGE_TOLERANCE_SECONDS = 2 * CPU_SAMPLE_SECONDS;
  private record Position(String level, int x, int z) {}

  private static final class Stage {
    private final Map<Position, Long> endings = new HashMap<>();
    private String unavailable;

    void add(String level, Object x, Object z, long second) {
      if (unavailable != null) return;
      if (level == null || level.isBlank() || !(x instanceof Integer cx) || !(z instanceof Integer cz)) {
        unavailable = "faltam dimensão ou coordenadas válidas";
      } else {
        endings.merge(new Position(level, cx, cz), second, Long::min);
        if (endings.size() <= MAX_POSITIONS_PER_STAGE) return;
        unavailable = "limite de posições do leitor atingido";
      }
      endings.clear();
    }

    void describe(PrintWriter out, String name, int seconds) {
      if (endings.isEmpty()) {
        out.println(name + " | " + (unavailable == null ? "sem eventos dessa etapa" : unavailable));
        return;
      }
      Map<String, Map<Long, Integer>> levels = new TreeMap<>();
      Map<Long, Integer> total = new TreeMap<>();
      endings.forEach((pos, second) -> {
        levels.computeIfAbsent(pos.level(), key -> new TreeMap<>()).merge(second, 1, Integer::sum);
        total.merge(second, 1, Integer::sum);
      });
      levels.forEach((level, counts) -> printRate(out, name + " " + level, counts, seconds));
      if (levels.size() > 1) printRate(out, name + " total", total, seconds);
    }
  }

  private final Stage noise = new Stage();
  private final Stage full = new Stage();
  private long firstSample = Long.MAX_VALUE;
  private long lastSample = Long.MIN_VALUE;
  private boolean dataLost;

  void noteDataLoss() {
    dataLost = true;
  }

  void sampleCpuAt(long second) {
    firstSample = Math.min(firstSample, second);
    lastSample = Math.max(lastSample, second);
  }

  void accept(String level, String stage, Object x, Object z, long second) {
    if (stage == null || dataLost) return;
    switch (stage.toLowerCase(Locale.ROOT)) {
      case "noise", "minecraft:noise" -> noise.add(level, x, z, second);
      case "full", "minecraft:full" -> full.add(level, x, z, second);
    }
  }

  void write(PrintWriter out, int seconds) {
    out.println();
    out.printf("Chunks únicos por etapa na janela programada de %d s (inclui tempo parado)%n", seconds);
    if (dataLost) {
      out.println("O JFR informou perda de dados. Taxas omitidas e demais amostras parciais.");
      return;
    }
    boolean shortWindow = seconds > EDGE_TOLERANCE_SECONDS &&
        (firstSample > lastSample || lastSample - firstSample < seconds - EDGE_TOLERANCE_SECONDS);
    if (shortWindow) out.println("Cobertura temporal incerta pelas amostras de CPU. Média omitida.");
    out.println("Etapa e dimensão | únicos | média (chunks/s) | pico por segundo UTC | início do segundo (UTC)");
    int window = shortWindow ? 0 : seconds;
    noise.describe(out, "NOISE", window);
    full.describe(out, "FULL", window);
    out.println("NOISE mede terreno. FULL mede a etapa final registrada, não a entrega ao jogador.");
    out.println("Cada posição conta uma vez por dimensão e etapa. Não some as etapas.");
    out.println();
  }

  private static void printRate(PrintWriter out, String label, Map<Long, Integer> counts, int seconds) {
    int unique = counts.values().stream().mapToInt(Integer::intValue).sum();
    var peak = counts.entrySet().stream().max(Map.Entry.comparingByValue()).orElseThrow();
    String average = seconds > 0 ? String.format(Locale.ROOT, "%.2f", (double) unique / seconds) : "indisponível";
    out.printf(Locale.ROOT, "%s | %d | %s | %d | %s%n", label, unique, average, peak.getValue(), Instant.ofEpochSecond(peak.getKey()));
  }
}
