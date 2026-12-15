import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { parseServerLine, type ServerLogEvent } from '../minecraft/server-log'

const GAME_LOG = join('logs', 'latest.log')
const HEAD_BYTES = 64
// A game's log has plenty that looks like a dedicated server's; only who comes and goes means the same.
const PLAYER_EVENTS = new Set<ServerLogEvent['kind']>(['connected', 'joined', 'left'])
// Only the script's own logger, so nothing typed in chat can pass for it.
const SCRIPT_LINE = /^(?:(?!\]: ).)*\[KubeJS Server\/\]: .*\[glub-glub-lan\] (open|saved|failed)$/

// A handler that threw left the host unprepared or the world unshared.
const SCRIPT_FAILED_LINE = /^(?:(?!\]: ).)*\[KubeJS Server\/\]: glub_glub_lan\.js#\d+: Error in 'ServerEvents\.loaded'/

export interface LanLogEvent {
  event: ServerLogEvent
  gameDir: string
}

export function parseGameLine(line: string): ServerLogEvent | undefined {
  const word = SCRIPT_LINE.exec(line.trimEnd())?.[1]
  if (word) return { kind: word === 'open' ? 'ready' : word === 'saved' ? 'saved' : 'script-failed' }
  if (SCRIPT_FAILED_LINE.test(line)) return { kind: 'script-failed' }
  const event = parseServerLine(line.trimEnd())
  return event && PLAYER_EVENTS.has(event.kind) ? event : undefined
}

/** Follows the log of one game from where it stood, starting over when the game is opened again. */
export class GameLogTail {
  private offset = 0
  private head = ''
  private partialLine = ''

  constructor(private readonly gameDir: string) {}

  async skipToEnd(): Promise<void> {
    await this.read()
  }

  async read(): Promise<LanLogEvent[]> {
    const file = await open(join(this.gameDir, GAME_LOG)).catch(() => undefined)
    if (!file) return []
    try {
      const { size } = await file.stat()
      const head = size < HEAD_BYTES ? '' : (await file.read(Buffer.alloc(HEAD_BYTES), 0, HEAD_BYTES, 0)).buffer.toString('utf8')
      if (size < this.offset || (this.head && head !== this.head)) this.offset = 0
      this.head = head
      if (size === this.offset) return []
      const { buffer, bytesRead } = await file.read(Buffer.alloc(size - this.offset), 0, size - this.offset, this.offset)
      this.offset += bytesRead
      const lines = (this.partialLine + buffer.toString('utf8', 0, bytesRead)).split('\n')
      this.partialLine = lines.pop() ?? ''
      return lines.flatMap((line) => {
        const event = parseGameLine(line)
        return event ? [{ event, gameDir: this.gameDir }] : []
      })
    } finally {
      await file.close()
    }
  }
}
