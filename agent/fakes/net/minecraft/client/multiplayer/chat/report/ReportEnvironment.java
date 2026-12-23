package net.minecraft.client.multiplayer.chat.report;

public class ReportEnvironment {
  public static class Server {
    public static class ThirdParty {
      private final String f_238648_;
      public ThirdParty(String address) { f_238648_ = address; }
    }

    public static class Realm {}
  }

  final Object f_238655_;
  public ReportEnvironment(Object server) { f_238655_ = server; }
}
