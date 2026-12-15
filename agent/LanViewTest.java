import java.util.function.Function;

public class LanViewTest {
  private static final int PERSONAL_VIEW = 16;
  private static final int GROUP_VIEW = 7;
  private static final int MANUAL_VIEW = 9;

  private interface Codec {
    Integer encode(Integer value);

    default Codec xmap(Function<Integer, Integer> decode, Function<Integer, Integer> encode) {
      return value -> encode(encode.apply(value));
    }
  }

  // The option and save path used by the integrated game, without starting Minecraft.
  private static class ViewOption {
    private final Codec f_231477_ = value -> value;
    private Integer view = PERSONAL_VIEW;

    Codec m_231554_() { return f_231477_; }
    Integer m_231551_() { return view; }
    void m_231514_(Integer next) { view = next; }
    int savedView() { return m_231554_().encode(m_231551_()); }
  }

  public static void main(String[] args) throws Exception {
    ViewOption crashed = new ViewOption();
    GlubLanAgent.useGroupView(crashed, GROUP_VIEW);
    assert crashed.view == GROUP_VIEW;
    assert crashed.savedView() == PERSONAL_VIEW;

    ViewOption normal = new ViewOption();
    Codec original = normal.m_231554_();
    assert GlubLanAgent.useGroupView(normal, PERSONAL_VIEW) == null;
    GlubLanAgent.Action restore = GlubLanAgent.useGroupView(normal, GROUP_VIEW);
    restore.run();
    assert normal.view == PERSONAL_VIEW;
    assert normal.m_231554_() == original;

    restore = GlubLanAgent.useGroupView(normal, GROUP_VIEW);
    normal.m_231514_(MANUAL_VIEW);
    assert normal.savedView() == MANUAL_VIEW;
    restore.run();
    assert normal.view == MANUAL_VIEW;
    assert normal.m_231554_() == original;

    ViewOption interrupted = new ViewOption() {
      @Override void m_231514_(Integer next) {
        super.m_231514_(next);
        if (next == PERSONAL_VIEW) throw new IllegalStateException("View callback failed");
      }
    };
    Codec personal = interrupted.m_231554_();
    GlubLanAgent.Action release = GlubLanAgent.useGroupView(interrupted, GROUP_VIEW);
    try {
      release.run();
      throw new AssertionError("View callback failure was ignored");
    } catch (java.lang.reflect.InvocationTargetException expected) {
      assert expected.getCause() instanceof IllegalStateException;
      assert interrupted.m_231554_() == personal;
    }

    ViewOption incompatible = new ViewOption() {
      @Override Codec m_231554_() { return original; }
    };
    Codec untouched = incompatible.f_231477_;
    try {
      GlubLanAgent.useGroupView(incompatible, GROUP_VIEW);
      throw new AssertionError("Unprotected view accepted");
    } catch (IllegalStateException expected) {
      assert incompatible.view == PERSONAL_VIEW;
      assert incompatible.f_231477_ == untouched;
    }
  }
}
