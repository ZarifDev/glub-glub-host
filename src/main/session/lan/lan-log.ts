import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { StringDecoder } from 'node:string_decoder'
import { parseServerLine, type ServerLogEvent } from '../minecraft/server-log'

const GAME_LOG = join('logs', 'latest.log')
const HEAD_BYTES = 64
const READ_BYTES = 64 * 1024
const MAX_LINE_LENGTH = 16 * 1024
const TICK_DELAY = /^\[[^\]]+\] \[Server thread\/WARN\](?: \[[^\]]+\])?: Can't keep up! Is the server overloaded\? Running (\d+)ms or (\d+) ticks behind\s*$/
const PLAYER_EVENTS = new Set<ServerLogEvent['kind']>(['connected', 'joined', 'left'])
export interface LanLogEvent {
  event: ServerLogEvent
  gameDir: string
}

export function parseGameLine(line: string): ServerLogEvent | undefined {
  const delay = TICK_DELAY.exec(line)
  if (delay) return { kind: 'tick-delay', millis: Number(delay[1]), ticks: Number(delay[2]) }
  const event = parseServerLine(line.trimEnd())
  return event && PLAYER_EVENTS.has(event.kind) ? event : undefined
}

/** Follows the log of one game from where it stood, starting over when the game is opened again. */
export class GameLogTail {
  private offset = 0
  private head = ''
  private partialLine = ''
  private decoder = new StringDecoder('utf8')
  private skippingLine = false

  constructor(readonly gameDir: string) {}

  async skipToEnd(): Promise<void> {
    await this.read(true)
  }

  async read(skipExisting = false): Promise<LanLogEvent[]> {
    const file = await open(join(this.gameDir, GAME_LOG)).catch(() => undefined)
    if (!file) return []
    try {
      const { size } = await file.stat()
      const head = size < HEAD_BYTES ? '' : (await file.read(Buffer.alloc(HEAD_BYTES), 0, HEAD_BYTES, 0)).buffer.toString('utf8')
      if (skipExisting || size < this.offset || (this.head && head !== this.head)) {
        this.offset = skipExisting ? size : 0
        this.partialLine = ''
        this.decoder = new StringDecoder('utf8')
        this.skippingLine = false
      }
      this.head = head
      if (size === this.offset) return []
      const events: LanLogEvent[] = []
      const buffer = Buffer.allocUnsafe(Math.min(READ_BYTES, size - this.offset))
      while (this.offset < size) {
        const { bytesRead } = await file.read(buffer, 0, Math.min(buffer.length, size - this.offset), this.offset)
        if (!bytesRead) break
        this.offset += bytesRead
        this.collect(this.decoder.write(buffer.subarray(0, bytesRead)), events)
      }
      return events
    } finally {
      await file.close()
    }
  }

  private collect(text: string, events: LanLogEvent[]): void {
    const lines = text.split('\n')
    for (const fragment of lines.slice(0, -1)) {
      if (!this.skippingLine && this.partialLine.length + fragment.length <= MAX_LINE_LENGTH) {
        const event = parseGameLine(this.partialLine + fragment)
        if (event) events.push({ event, gameDir: this.gameDir })
      }
      this.skippingLine = false
      this.partialLine = ''
    }
    if (this.skippingLine) return
    this.partialLine += lines.at(-1) ?? ''
    if (this.partialLine.length > MAX_LINE_LENGTH) {
      this.skippingLine = true
      this.partialLine = ''
    }
  }
}
