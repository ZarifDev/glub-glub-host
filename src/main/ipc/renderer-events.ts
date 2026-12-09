import type { BrowserWindow } from 'electron'

export class RendererEvents {
  private readonly latest = new Map<string, unknown>()

  constructor(private readonly getWindow: () => BrowserWindow | undefined) {}

  send(channel: string, payload: unknown): void {
    this.latest.set(channel, payload)
    this.getWindow()?.webContents.send(channel, payload)
  }

  replay(): void {
    for (const [channel, payload] of this.latest) this.getWindow()?.webContents.send(channel, payload)
  }
}
