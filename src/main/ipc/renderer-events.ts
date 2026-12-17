import type { BrowserWindow } from 'electron'
import type { WorldRepo } from '../../shared/contract'
import { repoKey } from '../../shared/world-repo'

export class RendererEvents {
  private readonly latest = new Map<string, { channel: string; payload: unknown }>()

  constructor(private readonly getWindow: () => BrowserWindow | undefined) {}

  send(channel: string, payload: unknown, repo?: WorldRepo): void {
    this.latest.set(repo ? `${channel}/${repoKey(repo)}` : channel, { channel, payload })
    this.getWindow()?.webContents.send(channel, payload)
  }

  replay(): void {
    for (const { channel, payload } of this.latest.values()) this.getWindow()?.webContents.send(channel, payload)
  }
}
