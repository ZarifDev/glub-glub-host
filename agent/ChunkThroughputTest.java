import java.io.PrintWriter;
import java.io.StringWriter;

public final class ChunkThroughputTest {
  private static final int WINDOW_SECONDS = 60;

  private static String summary(ChunkThroughput capture) {
    StringWriter text = new StringWriter();
    capture.write(new PrintWriter(text), WINDOW_SECONDS);
    return text.toString();
  }

  public static void main(String[] args) {
    ChunkThroughput capture = new ChunkThroughput();
    capture.accept("a", "full", 0, 0, 22);
    capture.accept("a", "minecraft:full", 0, 0, 10);
    capture.accept("a", "full", 0, 1, 10);
    capture.accept("b", "full", 0, 0, 22);
    capture.accept("b", "full", 1, 0, 22);
    capture.accept("b", "full", 2, 0, 22);
    capture.accept("a", "noise", null, 0, 10);
    capture.sampleCpuAt(50);
    capture.sampleCpuAt(10);
    String partial = summary(capture);
    assert partial.contains("FULL total | 5 | indisponível | 3 | 1970-01-01T00:00:22Z") : partial;

    capture.sampleCpuAt(0);
    capture.sampleCpuAt(59);
    String complete = summary(capture);
    assert complete.contains("FULL a | 2 | 0.03 | 2 | 1970-01-01T00:00:10Z") : complete;
    assert complete.contains("FULL total | 5 | 0.08 | 3 | 1970-01-01T00:00:22Z") : complete;
    assert complete.contains("NOISE | faltam") : complete;

    capture.noteDataLoss();
    String lost = summary(capture);
    assert lost.contains("perda de dados") && !lost.contains("FULL total") : lost;
  }
}
