import { execFile } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { createServer, type AddressInfo, type Socket } from 'node:net'
import { dirname, join, resolve as resolvePath } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { listOpenGames } from '../../mods/running-games'
import { pathExists } from '../../storage/stored-file'

const execFileAsync = promisify(execFile)

const LOOPBACK = '127.0.0.1'
const TOKEN_BYTES = 16
const ATTACH_TIMEOUT_MS = 30_000
// A game still starting, or one gone by the next look, may refuse; only one that keeps refusing is a failure.
const ATTACH_ATTEMPTS = 3
const RETRY_INTERVAL_MS = 5_000
// The agent says where it is before the attach ends, but the socket may be read a moment later.
const HELLO_WAIT_MS = 2_000
const HELLO_CHECK_MS = 50

export interface LanAgent {
  /** A command, as typed into a server, for every game listening. */
  send(line: string): void
  /** Loads the agent into the games opened since the last call. */
  attachOpenGames(): Promise<void>
  /** The folders of the games the agent is in now, as compared by `gameKey`. */
  connectedGames(): Set<string>
  close(): void
}

export const gameKey = (dir: string): string => resolvePath(dir).toLowerCase()

// The game holds the jar it loaded: from the install folder, that would stop the app from updating.
async function copyForGames(jarPath: string, cacheDir: string): Promise<string> {
  const hash = createHash('sha1').update(await readFile(jarPath)).digest('hex').slice(0, 8)
  const copy = join(cacheDir, `glub-lan-agent-${hash}.jar`)
  if (!(await pathExists(copy))) {
    await mkdir(cacheDir, { recursive: true })
    await copyFile(jarPath, copy)
  }
  return copy
}

/** `config` is what every game is told first; `onLine` gets each thing a game says back. */
export type StartLanAgent = (config: string, onLine: (line: string) => void) => Promise<LanAgent>

/** The agent in agent/GlubLanAgent.java, talking over a socket only this PC reaches. */
export const startLanAgent =
  (jarPath: string, cacheDir: string): StartLanAgent =>
  async (config, onLine) => {
    const jar = await copyForGames(jarPath, cacheDir)
    const token = randomBytes(TOKEN_BYTES).toString('hex')
    /** Each game's socket, and the folders it may be playing from. */
    const games = new Map<Socket, string[]>()
    const attached = new Set<number>()
    const refusals = new Map<number, { count: number; at: number }>()
    let attaching: Promise<void> | undefined
    const server = createServer((socket) => {
      // A game that closes resets its connection.
      socket.on('error', () => socket.destroy())
      socket.on('close', () => games.delete(socket))
      createInterface({ input: socket })
        .on('error', () => socket.destroy())
        .on('line', (line) => {
          const dirs = games.get(socket)
          if (dirs) {
            const [word, ...found] = line.split('\t')
            if (word === 'game') dirs.push(...found.filter(Boolean).map(gameKey))
            return onLine(line)
          }
          if (line !== token) return socket.destroy()
          games.set(socket, [])
          socket.write(`${config}\n`)
        })
    })
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, LOOPBACK, resolve)
    })
    const { port } = server.address() as AddressInfo

    const attach = async (pid: number, gameJava: string, listedDir = ''): Promise<void> => {
      // The game's own Java can attach to it; a launcher's runtime comes with what that needs.
      const java = join(dirname(gameJava), 'java.exe')
      try {
        const before = connectedGames().size
        await execFileAsync(java, ['-cp', jar, 'Attach', String(pid), jar, `${port};${token};${listedDir}`], { windowsHide: true, timeout: ATTACH_TIMEOUT_MS })
        for (let waited = 0; waited < HELLO_WAIT_MS && connectedGames().size === before; waited += HELLO_CHECK_MS) await delay(HELLO_CHECK_MS)
        console.log('Agente da LAN no jogo', pid)
      } catch (error) {
        console.warn('Agente da LAN não entrou no jogo', pid, error)
        const count = (refusals.get(pid)?.count ?? 0) + 1
        refusals.set(pid, { count, at: Date.now() })
        // Tried again for as long as it is open; said once.
        attached.delete(pid)
        if (count === ATTACH_ATTEMPTS) onLine('failed')
      }
    }

    function connectedGames(): Set<string> {
      return new Set([...games.values()].flat())
    }

    return {
      send: (line) => games.forEach((_dirs, socket) => socket.write(`${line}\n`)),
      connectedGames,
      // One round at a time: listing the games takes longer than the interval it is asked at.
      attachOpenGames: () =>
        (attaching ??= (async () => {
          for (const { pid, java, dir } of await listOpenGames()) {
            if (!pid || !java || attached.has(pid) || Date.now() - (refusals.get(pid)?.at ?? 0) < RETRY_INTERVAL_MS) continue
            attached.add(pid)
            await attach(pid, java, dir)
          }
        })().finally(() => (attaching = undefined))),
      close() {
        server.close()
        games.forEach((_dirs, socket) => socket.destroy())
      }
    }
  }
