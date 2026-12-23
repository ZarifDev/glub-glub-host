import { execFile } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { createServer, type AddressInfo, type Socket } from 'node:net'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { listOpenGames } from '../../mods/running-games'
import { folderKey } from '../../storage/folder-key'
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
// Only a Java that has it can attach; some launchers give the game one without.
const ATTACH_LIBRARY = 'attach.dll'

export interface LanAgent {
  /** Before the game reports opening the world, its saves folder identifies it. */
  send(line: string, folder?: string): void
  /** Loads the agent into a process already known, and waits for it to answer. */
  attach(pid: number, java: string, dir: string): Promise<void>
  /** Loads the agent into the games opened since the last call. */
  attachOpenGames(): Promise<void>
  /** The folders of the games the agent is in now, as compared by `folderKey`. */
  connectedGames(): Set<string>
  close(): void
}

/** What Java said when it could not attach, without the command, which carries the token. */
function attachFailure(error: unknown): string {
  const stderr = String((error as { stderr?: unknown }).stderr ?? '')
  const reason = stderr.split(/\r?\n/).find((line) => /(Exception|Error)\b/.test(line)) ?? (error as Error).message?.split(/\r?\n/)[0]
  return (reason ?? String(error)).trim()
}

export const LAN_AGENT_COPY_PREFIX = 'glub-lan-agent-'

/** The name of the copy games load, which changes with the agent's content. */
export const lanAgentCopyName = async (jarPath: string): Promise<string> =>
  `${LAN_AGENT_COPY_PREFIX}${createHash('sha1').update(await readFile(jarPath)).digest('hex').slice(0, 8)}.jar`

// The game holds the jar it loaded: from the install folder, that would stop the app from updating.
async function copyForGames(jarPath: string, cacheDir: string): Promise<string> {
  const copy = join(cacheDir, await lanAgentCopyName(jarPath))
  if (!(await pathExists(copy))) {
    await mkdir(cacheDir, { recursive: true })
    await copyFile(jarPath, copy)
  }
  return copy
}

export interface LanGame {
  readonly pid?: number
  folders: string[]
  send(line: string): void
}

/** Attach failures arrive before a game can identify itself. */
export type StartLanAgent = (config: string, onLine: (line: string, game?: LanGame) => void) => Promise<LanAgent>

/**
 * The agent in agent/GlubLanAgent.java, talking over a socket only this PC reaches. `attacherJava` is the app's own
 * Java with jdk.attach, for a game whose Java lacks it.
 */
export const startLanAgent =
  (jarPath: string, cacheDir: string, attacherJava: string): StartLanAgent =>
  async (config, onLine) => {
    const jar = await copyForGames(jarPath, cacheDir)
    const pendingGames = new Map<string, number>()
    /** Each game's socket, and the folders it may be playing from. */
    const games = new Map<Socket, LanGame>()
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
          const game = games.get(socket)
          if (game) {
            const [word, ...found] = line.split('\t')
            if (word === 'game') game.folders.push(...found.filter(Boolean).map(folderKey))
            return onLine(line, game)
          }
          const pid = pendingGames.get(line)
          if (!pid) return socket.destroy()
          pendingGames.delete(line)
          games.set(socket, {
            get pid() {
              return socket.destroyed ? undefined : pid
            },
            folders: [],
            send: (command) => socket.write(`${command}\n`)
          })
          socket.write(`${config}\n`)
        })
    })
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, LOOPBACK, resolve)
    })
    const { port } = server.address() as AddressInfo

    /** The game's own Java, proven with its game, when it can attach; the app's otherwise or when it fails. */
    const attachAny = async (pid: number, gameJava: string, listedDir: string): Promise<void> => {
      const own = join(dirname(gameJava), 'java.exe')
      const javas = [...((await pathExists(join(dirname(own), ATTACH_LIBRARY))) ? [own] : []), attacherJava]
      const token = randomBytes(TOKEN_BYTES).toString('hex')
      pendingGames.set(token, pid)
      const failures: string[] = []
      for (const java of javas) {
        try {
          await execFileAsync(java, ['-cp', jar, 'Attach', String(pid), jar, `${port};${token};${listedDir}`], { windowsHide: true, timeout: ATTACH_TIMEOUT_MS })
          return console.log('Agente da LAN no jogo', pid, 'pelo Java', java)
        } catch (error) {
          failures.push(`${java}: ${attachFailure(error)}`)
        }
      }
      pendingGames.delete(token)
      throw new Error(failures.join(' | '))
    }

    const attach = async (pid: number, gameJava: string, listedDir = ''): Promise<void> => {
      try {
        const before = connectedGames().size
        await attachAny(pid, gameJava, listedDir)
        for (let waited = 0; waited < HELLO_WAIT_MS && connectedGames().size === before; waited += HELLO_CHECK_MS) await delay(HELLO_CHECK_MS)
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error)
        console.warn('Agente da LAN não entrou no jogo', pid, reason)
        const count = (refusals.get(pid)?.count ?? 0) + 1
        refusals.set(pid, { count, at: Date.now() })
        // Tried again for as long as it is open; said once.
        attached.delete(pid)
        if (count === ATTACH_ATTEMPTS) onLine(`failed\t${reason}`)
      }
    }

    function connectedGames(): Set<string> {
      return new Set([...games.values()].flatMap((game) => game.folders))
    }

    return {
      send: (line, folder) => games.forEach((game) => {
        if (!folder || game.folders.includes(folderKey(folder))) game.send(line)
      }),
      attach,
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
        games.forEach((_game, socket) => socket.destroy())
      }
    }
  }
