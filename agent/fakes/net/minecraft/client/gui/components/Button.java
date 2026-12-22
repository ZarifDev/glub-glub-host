package net.minecraft.client.gui.components;

import net.minecraft.network.chat.Component;

public class Button {
  public interface OnPress { void m_93750_(Button button); }

  private final Component label;
  protected final OnPress f_93717_;

  public Button(String key, OnPress press) {
    label = Component.m_237115_(key);
    f_93717_ = press;
  }

  public Component m_6035_() { return label; }
  public void press() { f_93717_.m_93750_(this); }
}
