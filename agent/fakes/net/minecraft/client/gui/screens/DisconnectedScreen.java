package net.minecraft.client.gui.screens;

import net.minecraft.network.chat.Component;

public class DisconnectedScreen {
  public final String reason;

  public DisconnectedScreen(Object parent, Component title, Component reason) { this.reason = reason.getString(); }
}
