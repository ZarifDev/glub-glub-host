/**
 * Whole evenings between friends: the real session, lock, sync and LAN script, against a GitHub in memory
 * that fails on demand, a fake dedicated server and a fake game.
 */
import { syncPathsFor } from '../sync/sync-paths'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HostingMode, SessionStatus } from '../../shared/contract'
import { gitBlobSha } from '../github/git-blob-sha'
import { COMMAND_ACCESS_FILE, SETTINGS_FILE } from '../group/repo-layout'
import { offlineUuid } from '../world/carry-player-data'
import { folderKey } from '../storage/folder-key'
import { PlaySession } from './play-session'

const HOST_ADDRESS = '26.0.0.1'
const RELAY_ADDRESS = 'mundo.e4mc.link'
const LEVEL_NAME = 'mundo'

const world = vi.hoisted(() => ({
  open: new Set<string>(),
  serving: new Set<string>(),
  servers: [] as FakeServerHandle[],
  bridges: { opened: 0, closed: 0, tunnels: 0 },
  /** The server's Java never finishes downloading. */
  isRuntimeStuck: false,
  modsStep: async (_signal: AbortSignal): Promise<void> => undefined,
  networkStep: async (_signal: AbortSignal): Promise<void> => undefined,
  /** Ends the wait of a step that cannot be interrupted, when one is held. */
  crashCheck: undefined as Promise<boolean> | undefined
}))

interface FakeServerHandle {
  commands: string[]
  emit(event: object): void
  play(playerName: string): void
  exit(failure?: string, hasReachedWorld?: boolean): void
  worldDir: string
}

// Every wait in the app, retries included, passes in milliseconds.
vi.mock('node:timers/promises', async (original) => {
  const real = await original<typeof import('node:timers/promises')>()
  return { ...real, setTimeout: (ms: number, value?: unknown, options?: object) => real.setTimeout(Math.min(ms, 15), value, options) }
})
vi.mock('../sync/retry-backoff', () => ({ retryDelay: () => 10 }))
vi.mock('../world/world-lock', () => ({ isWorldOpen: async (dir: string) => world.open.has(dir) }))
vi.mock('../bridge/bridge', () => ({
  openHostBridge: async () => (world.bridges.opened++, { port: 0, sealedPort: 0, key: 'chave', close: () => world.bridges.closed++ }),
  openGuestBridge: async () => ({ port: 0, close: () => {} }),
  HOST_BRIDGE_PORT: 0
}))
vi.mock('../bridge/public-tunnel', () => ({
  openPublicTunnel: ({ onAddress }: { onAddress: (address: object) => void }) => {
    world.bridges.tunnels++
    onAddress({ host: 'tunel', port: 1 })
    return { close: () => {} }
  }
}))
vi.mock('./tcp-probe', () => ({ isPortOpen: async (ip: string) => world.serving.has(ip) }))
vi.mock('./own-address', () => ({ isOwnAddress: (address: string) => address === '26.0.0.1' }))
vi.mock('./minecraft/server-list-ping', () => ({ fetchOnlinePlayers: async () => [] }))
vi.mock('./minecraft/minecraft-server', () => ({
  MinecraftServerProcess: class {
    commands: string[] = []
    failure?: string
    hasReachedWorld = false
    readonly isClosedByPlayer = false
    readonly worldDir: string
    readonly exited: Promise<void>
    private done!: () => void

    constructor(
      launch: { worldDir: string },
      readonly emit: (event: object) => void
    ) {
      this.worldDir = launch.worldDir
      this.exited = new Promise((resolve) => (this.done = resolve))
      world.open.add(this.worldDir)
      world.serving.add('26.0.0.1')
      world.servers.push(this as unknown as FakeServerHandle)
    }

    /** Loads the world and lets someone in, who leaves a mark on it and on their own file. */
    play(playerName: string): void {
      this.hasReachedWorld = true
      this.emit({ kind: 'ready' })
      this.emit({ kind: 'joined', playerName })
      appendFileSync(join(this.worldDir, 'history.txt'), `${playerName}\n`)
      addItem(this.worldDir, offlineUuid(playerName), playerName)
    }

    exit(failure?: string, hasReachedWorld = this.hasReachedWorld): void {
      this.failure = failure
      this.hasReachedWorld = hasReachedWorld
      world.open.delete(this.worldDir)
      world.serving.delete('26.0.0.1')
      this.done()
    }

    sendCommand(line: string): void {
      this.commands.push(line)
    }
    async stop(): Promise<void> {
      this.exit()
    }
    kill(): void {
      this.exit()
    }
  }
}))

// NBT, only the parts the app reads.
const text = (value: string): Buffer => {
  const bytes = Buffer.from(value)
  const length = Buffer.alloc(2)
  length.writeUInt16BE(bytes.length)
  return Buffer.concat([length, bytes])
}
const tag = (type: number, name: string, payload: Buffer): Buffer => Buffer.concat([Buffer.from([type]), text(name), payload])
const compound = (...entries: Buffer[]): Buffer => Buffer.concat([...entries, Buffer.from([0])])
const uuidTag = (uuid: string): Buffer => {
  const payload = Buffer.alloc(20)
  payload.writeInt32BE(4)
  Buffer.from(uuid.replaceAll('-', ''), 'hex').copy(payload, 4)
  return tag(11, 'UUID', payload)
}
const level = (player?: Buffer): Buffer =>
  gzipSync(tag(10, '', compound(tag(10, 'Data', compound(tag(8, 'LevelName', text(LEVEL_NAME)), ...(player ? [tag(10, 'Player', player)] : []))))))

const playerFile = (worldDir: string, uuid: string): string => join(worldDir, 'playerdata', `${uuid}.dat`)
/** A player file is the unnamed compound; the items are kept as one readable string inside it. */
const itemsOf = (worldDir: string, uuid: string): string[] => {
  if (!existsSync(playerFile(worldDir, uuid))) return []
  return /items=([A-Za-z0-9_,]*);/.exec(gunzipSync(readFileSync(playerFile(worldDir, uuid))).toString())?.[1].split(',') ?? []
}
const playerPayload = (uuid: string, items: string[]): Buffer => compound(uuidTag(uuid), tag(8, 'Items', text(`items=${items.join(',')};`)))
function addItem(worldDir: string, uuid: string, item: string): Buffer {
  const payload = playerPayload(uuid, [...itemsOf(worldDir, uuid), item])
  mkdirSync(join(worldDir, 'playerdata'), { recursive: true })
  writeFileSync(playerFile(worldDir, uuid), gzipSync(tag(10, '', payload)))
  return payload
}

type Fault = 'offline' | 'lost-answer' | 'server-error'

/** A GitHub in memory. The world branch may only move to a world that contains the one it replaces. */
class FakeGitHub {
  private readonly blobs = new Map<string, Buffer>()
  private readonly trees = new Map<string, Map<string, string>>()
  private readonly commits = new Map<string, string>()
  private readonly files = new Map<string, { sha: string; content: string }>()
  private sequence = 0
  head?: string
  isDown = false
  /** Accepts the connection and never answers. */
  isHanging = false
  private readonly unanswered: (() => void)[] = []
  dropConnections(): void {
    this.isHanging = false
    for (const drop of this.unanswered.splice(0)) drop()
  }
  nextFault: () => Fault | undefined = () => undefined
  readonly violations: string[] = []

  readonly fetch = async (url: string, init: RequestInit): Promise<Response> => {
    if (this.isDown) throw new TypeError('offline')
    if (this.isHanging) {
      return new Promise((_, reject) => this.unanswered.push(() => reject(new TypeError('connection reset'))))
    }
    const fault = this.nextFault()
    if (fault === 'offline') throw new TypeError('offline')
    if (fault === 'server-error') return this.json({ message: 'boom' }, 502)
    const response = this.answer(url.split('/repos/amigos/mundo')[1] ?? '', init.method ?? 'GET', init.body ? JSON.parse(String(init.body)) : undefined)
    if (fault === 'lost-answer') throw new TypeError('answer lost')
    return response
  }

  read(path: string): string | undefined {
    const sha = this.head && this.trees.get(this.commits.get(this.head)!)!.get(path)
    return sha ? this.blobs.get(sha)!.toString() : undefined
  }

  readBytes(path: string): Buffer {
    return this.blobs.get(this.trees.get(this.commits.get(this.head!)!)!.get(path)!)!
  }

  lock(): { playerName: string; relayAddress?: string; tunnel?: object; hasUnsentWorld: boolean } | undefined {
    const file = this.files.get('host.json')
    return file && JSON.parse(Buffer.from(file.content, 'base64').toString())
  }

  stealLock(login: string): void {
    const lock = { login, playerName: login, radminIp: '26.0.0.9', heartbeatAt: new Date().toISOString(), hasUnsentWorld: false }
    this.files.set('host.json', { sha: `file-${++this.sequence}`, content: Buffer.from(JSON.stringify(lock)).toString('base64') })
  }

  put(name: string, value: object): void {
    this.files.set(name, { sha: `file-${++this.sequence}`, content: Buffer.from(JSON.stringify(value)).toString('base64') })
  }

  private json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status })
  }

  private move(commit: string): Response {
    const before = this.read('world/history.txt') ?? ''
    this.head = commit
    const after = this.read('world/history.txt') ?? ''
    if (!after.startsWith(before)) this.violations.push(`history ${JSON.stringify(before)} replaced by ${JSON.stringify(after)}`)
    const stored = this.trees.get(this.commits.get(commit)!)!
    if (!stored.has('world/level.dat')) this.violations.push('world sent without level.dat')
    else if (gunzipSync(this.blobs.get(stored.get('world/level.dat')!)!).includes('Player')) this.violations.push('world sent with a player inside level.dat')
    return this.json({})
  }

  private answer(path: string, method: string, body: any): Response {
    const missing = () => this.json({ message: 'Not Found' }, 404)
    const id = path.split('/').pop()!.split('?')[0]
    if (path.startsWith('/contents/')) return this.contents(id, method, body)
    if (path === '/git/ref/heads/lock') return this.json({ object: { sha: 'lock-commit' } })
    if (path.startsWith('/git/ref/')) return this.head ? this.json({ object: { sha: this.head } }) : missing()
    if (path.startsWith('/git/refs')) return this.move(body.sha)
    if (path === '/git/blobs') {
      const content = Buffer.from(body.content, 'base64')
      this.blobs.set(gitBlobSha(content), content)
      return this.json({ sha: gitBlobSha(content) })
    }
    if (path.startsWith('/git/blobs/')) return new Response(new Uint8Array(this.blobs.get(id)!))
    if (path === '/git/trees') {
      const tree = new Map(this.trees.get(body.base_tree) ?? [])
      for (const change of body.tree) change.sha ? tree.set(change.path, change.sha) : tree.delete(change.path)
      this.trees.set(`tree-${++this.sequence}`, tree)
      return this.json({ sha: `tree-${this.sequence}` })
    }
    if (path.startsWith('/git/trees/')) {
      const sha = this.commits.get(id)!
      const tree = [...this.trees.get(sha)!].map(([file, blob]) => ({ path: file, type: 'blob', sha: blob, size: this.blobs.get(blob)!.length }))
      return this.json({ sha, truncated: false, tree })
    }
    if (path === '/git/commits') {
      this.commits.set(`commit-${++this.sequence}`, body.tree)
      return this.json({ sha: `commit-${this.sequence}` })
    }
    if (path.startsWith('/git/commits/')) return this.json({ author: { name: 'ana', date: '2026-01-01T00:00:00Z' } })
    return missing()
  }

  private contents(name: string, method: string, body: any): Response {
    const current = this.files.get(name)
    if (method === 'GET') return current ? this.json(current) : this.json({ message: 'Not Found' }, 404)
    if (current?.sha !== body.sha) return this.json({ message: 'conflict' }, 409)
    if (method === 'DELETE') {
      this.files.delete(name)
      return this.json({})
    }
    const file = { sha: `file-${++this.sequence}`, content: body.content as string }
    this.files.set(name, file)
    return this.json({ content: { sha: file.sha }, commit: { sha: `c-${this.sequence}` } })
  }
}

interface Pc {
  /** Everything the screen went through, in order. */
  phases: SessionStatus['phase'][]
  /** What the app's agent holds with this PC's game. */
  agent?: { say(line: string): void; obey?: (line: string) => void }
  name: string
  session: PlaySession
  status(): SessionStatus
  worldDir: string
  gameDir: string
  isRelayModRemoved(): boolean
  play(mode: HostingMode): Promise<void>
  until(...phases: SessionStatus['phase'][]): Promise<void>
}

let root: string
let github: FakeGitHub
let pcs: Pc[]

async function setUpPc(name: string, hasWorld = false): Promise<Pc> {
  const serverDir = join(root, name, 'servidor')
  const gameDir = join(root, name, 'jogo')
  const worldDir = join(gameDir, 'saves', LEVEL_NAME)
  await mkdir(serverDir, { recursive: true })
  await mkdir(join(gameDir, 'mods'), { recursive: true })
  await mkdir(join(gameDir, 'logs'), { recursive: true })
  await writeFile(join(gameDir, 'logs', 'latest.log'), '')
  if (hasWorld) {
    await mkdir(worldDir, { recursive: true })
    await writeFile(join(worldDir, 'level.dat'), level())
    await writeFile(join(worldDir, 'history.txt'), '')
    await writeFile(join(serverDir, SETTINGS_FILE), JSON.stringify({ isOnlineMode: false, minecraftVersion: '1.20.1', mods: { loader: 'forge', loaderVersion: '47.4.20', files: [] } }))
  }
  let status: SessionStatus
  let isRelayModRemoved = false
  let pc: Pc
  const session = new PlaySession({
    repo: { owner: 'amigos', name: 'mundo' },
    credentials: { token: 't', onUnauthorized: () => undefined },
    login: name,
    playerName: name,
    serverDir,
    resolveWorldDir: async () => worldDir,
    readBackupLimit: async () => 1,
    readSyncIntervalMs: async () => 3_600_000,
    isAutoSyncEnabled: async () => false,
    publishStatus: (next) => {
      status = next
      pc?.phases.push(next.phase)
    },
    publishSyncStatus: () => undefined,
    loginAtAddress: () => undefined,
    readLoginsInGame: () => [],
    shareLoginsInGame: () => undefined,
    waitForRadminIp: async () => HOST_ADDRESS,
    joinRadminNetwork: (signal) => world.networkStep(signal),
    prepareMods: ({ signal }) => world.modsStep(signal),
    findMissingMods: async () => [],
    readMembers: async () => ['ana', 'bia', 'caio', 'davi'].map((login) => ({ login, nick: login })),
    removeRelayMod: async () => {
      const hadMod = !isRelayModRemoved
      isRelayModRemoved = true
      return hadMod
    },
    readGameDirs: () => [gameDir],
    readGameNames: async () => 'names',
    startLanAgent: async (_config, onLine) => {
      pc.agent = { say: onLine }
      return { send: (line) => pc.agent?.obey?.(line), attach: async () => undefined, attachOpenGames: async () => undefined, connectedGames: () => new Set([folderKey(gameDir)]), close: () => undefined }
    },
    ensureRuntime: async (_settings, _dir, _onProgress, signal) => {
      if (world.isRuntimeStuck) await new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
      return {} as never
    },
    ensureFirewallRules: async () => undefined,
    carryPlayerData: async () => undefined,
    killOrphanServer: async () => undefined,
    rejectCrashingMods: async () => world.crashCheck ?? false
  })
  pc = {
    phases: [],
    name,
    session,
    worldDir,
    gameDir,
    status: () => status,
    isRelayModRemoved: () => isRelayModRemoved,
    play: (mode) => session.play(mode),
    until: (...phases) => vi.waitFor(() => expect(phases).toContain(status.phase), { timeout: 15_000, interval: 5 })
  }
  session.open()
  pcs.push(pc)
  return pc
}

const server = (): FakeServerHandle => world.servers[world.servers.length - 1]

/** The host's game with the agent in it: the nick's id whatever the account, and the app's commands obeyed. */
function startGame(pc: Pc) {
  let inventory: Buffer
  const id = offlineUuid(pc.name)
  const log = (line: string) => appendFileSync(join(pc.gameDir, 'logs', 'latest.log'), `[01:00:00] [Server thread/INFO] ${line}\n`)
  const save = () => {
    writeFileSync(join(pc.worldDir, 'level.dat'), level(inventory))
    writeFileSync(playerFile(pc.worldDir, id), gzipSync(tag(10, '', inventory)))
  }
  const close = () => {
    pc.agent!.obey = undefined
    world.open.delete(pc.worldDir)
  }
  const quit = () => {
    save()
    log('[MinecraftServer/]: Conta left the game')
    close()
  }
  pc.agent!.obey = (line) => {
    expect(line).not.toMatch(/^save-(off|all|on)/)
    if (line === 'stop') quit()
  }
  world.open.add(pc.worldDir)
  inventory = addItem(pc.worldDir, id, pc.name)
  appendFileSync(join(pc.worldDir, 'history.txt'), `${pc.name}\n`)
  log('[MinecraftServer/]: Conta joined the game')
  pc.agent!.say('open')
  return {
    uuid: () => id,
    save,
    /** Leaving through the menu. */
    quit,
    /** The game dies: nothing else is saved or logged. */
    crash: close
  }
}

async function hostServer(pc: Pc): Promise<FakeServerHandle> {
  await pc.play('server')
  await pc.until('starting')
  server().play(pc.name)
  await pc.until('hosting')
  return server()
}

async function hostLan(pc: Pc) {
  await pc.play('lan')
  await pc.until('starting')
  const game = startGame(pc)
  await pc.until('hosting')
  return game
}

async function stop(pc: Pc): Promise<void> {
  await pc.session.stop()
  await pc.until('idle')
}

const history = (): string[] => (github.read('world/history.txt') ?? '').split('\n').filter(Boolean)
const items = async (nick: string): Promise<string[]> => {
  const path = `world/playerdata/${offlineUuid(nick)}.dat`
  return /items=([A-Za-z0-9_,]*);/.exec(gunzipSync(github.readBytes(path)).toString())?.[1].split(',') ?? []
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'glub-sim-'))
  github = new FakeGitHub()
  pcs = []
  world.open.clear()
  world.serving.clear()
  world.servers.length = 0
  world.isRuntimeStuck = false
  world.modsStep = world.networkStep = async () => undefined
  world.crashCheck = undefined
  Object.assign(world.bridges, { opened: 0, closed: 0, tunnels: 0 })
  vi.stubGlobal('fetch', github.fetch)
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(async () => {
  github.isDown = false
  github.nextFault = () => undefined
  for (const pc of pcs) {
    await pc.session.shutdown()
    pc.session.close()
  }
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  await rm(root, { recursive: true, force: true })
})

describe('evenings between friends', { timeout: 60_000 }, () => {
  it('says nobody is hosting only after looking', async () => {
    const pc = await setUpPc('ana')
    await pc.until('idle')
  })

  it('never sends the group a file emptied by a power cut', async () => {
    const pc = await setUpPc('ana', true)
    await hostServer(pc)
    await stop(pc)
    const sent = github.read('world/level.dat')
    await writeFile(join(pc.worldDir, 'level.dat'), Buffer.alloc(64))

    await hostServer(pc)
    await stop(pc)

    expect(sent).toBeTruthy()
    expect(github.read('world/level.dat')).toBe(sent)
  })

  it('makes the world of a new group before opening it to LAN, leaving out a mod that breaks it', async () => {
    const ana = await setUpPc('ana', true)
    await rm(ana.worldDir, { recursive: true })
    const playing = ana.play('lan')
    await vi.waitFor(() => expect(world.servers.length).toBe(1))
    server().exit('boot-failed', false)
    await vi.waitFor(() => expect(world.servers.length).toBe(2))
    await mkdir(ana.worldDir, { recursive: true })
    await writeFile(join(ana.worldDir, 'level.dat'), level())
    server().emit({ kind: 'ready' })
    await playing
    await vi.waitFor(() => expect(ana.status()).toMatchObject({ phase: 'starting', isWaitingForPlayer: true }))
    const game = startGame(ana)
    await ana.until('hosting')
    game.quit()
    await ana.until('idle')
    expect(world.servers.length).toBe(2)
    expect(github.read('world/level.dat')).toBeTruthy()
  })

  it('says why when the world of a new group cannot be made', async () => {
    const ana = await setUpPc('ana', true)
    await rm(ana.worldDir, { recursive: true })
    const playing = ana.play('lan')
    for (const count of [1, 2]) {
      await vi.waitFor(() => expect(world.servers.length).toBe(count))
      server().exit('out-of-memory', false)
    }
    await playing
    await ana.until('error')
    expect(ana.status().message).toBe('Memória insuficiente para o servidor')
  })

  it('passes the world along between two hosts', async () => {
    const ana = await setUpPc('ana', true)
    const bia = await setUpPc('bia')
    await hostServer(ana)

    await bia.play('server')
    expect(bia.status()).toMatchObject({ phase: 'remote-host', host: { playerName: 'ana' } })

    await stop(ana)
    expect(github.lock()).toBeUndefined()
    await hostServer(bia)
    await stop(bia)
    expect(history()).toEqual(['ana', 'bia'])
    expect(github.violations).toEqual([])
  })

  it('keeps one inventory per nick across LAN and server, whatever the account', async () => {
    const ana = await setUpPc('ana', true)
    const bia = await setUpPc('bia')
    const game = await hostLan(ana)
    const { backups } = syncPathsFor(join(root, 'ana', 'servidor'))
    expect(existsSync(backups)).toBe(false)
    expect(game.uuid()).toBe(offlineUuid('ana'))
    game.quit()
    await ana.until('idle')
    expect(await readdir(backups)).toHaveLength(1)
    expect(await items('ana')).toEqual(['ana'])

    await hostServer(bia)
    await stop(bia)
    await hostServer(ana)
    await stop(ana)
    const again = await hostLan(ana)
    again.quit()
    await ana.until('idle')

    expect(await items('ana')).toEqual(['ana', 'ana', 'ana'])
    expect(await items('bia')).toEqual(['bia'])
    expect(history()).toEqual(['ana', 'bia', 'ana', 'ana'])
    expect(github.violations).toEqual([])
  })

  it('closes the LAN world when asked and when the game dies', async () => {
    const ana = await setUpPc('ana', true)
    await hostLan(ana)
    await stop(ana)
    const game = await hostLan(ana)
    game.save()
    game.crash()
    await ana.until('idle')
    expect(history()).toEqual(['ana', 'ana'])
    expect(github.lock()).toBeUndefined()
    expect(github.violations).toEqual([])
  })

  it('goes on hosting when the host closes the game, until asked to stop', async () => {
    const ana = await setUpPc('ana', true)
    await hostLan(ana)
    const obey = ana.agent!.obey
    ana.agent!.say('hidden')
    await vi.waitFor(() => expect(ana.status()).toMatchObject({ phase: 'hosting', isGameHidden: true }))
    expect(github.lock()).toBeDefined()

    const asked: string[] = []
    ana.agent!.obey = (line) => asked.push(line)
    ana.session.returnToGame()
    expect(asked).toEqual(['show'])
    ana.agent!.say('shown')
    await vi.waitFor(() => expect(ana.status().isGameHidden).toBe(false))

    ana.agent!.obey = obey
    ana.agent!.say('hidden')
    await stop(ana)
    expect(ana.status().isGameHidden).toBeUndefined()
    expect(history()).toEqual(['ana'])
  })

  it('gives up a LAN world nobody opened', async () => {
    const ana = await setUpPc('ana', true)
    await ana.play('lan')
    await stop(ana)
    expect(github.lock()).toBeUndefined()
  })

  it('opens the spare ways with the server and closes them with it, unless the group turned them off', async () => {
    const ana = await setUpPc('ana', true)
    await hostServer(ana)
    await vi.waitFor(() => expect(github.lock()).toMatchObject({ tunnel: { host: 'tunel', port: 1, key: 'chave' } }))
    await stop(ana)
    await vi.waitFor(() => expect(world.bridges).toEqual({ opened: 1, closed: 1, tunnels: 1 }))

    await writeFile(join(root, 'ana', 'servidor', SETTINGS_FILE), JSON.stringify({ isOnlineMode: false, serverOptions: { isAutoSwitchEnabled: false } }))
    await hostServer(ana)
    expect(github.lock()).not.toHaveProperty('tunnel')
    expect(world.bridges).toEqual({ opened: 1, closed: 1, tunnels: 1 })
  })

  it('lets only one of two hosts who press play together', async () => {
    const ana = await setUpPc('ana', true)
    await hostServer(ana)
    await stop(ana)
    const bia = await setUpPc('bia')
    await Promise.all([ana.play('server'), bia.play('server')])
    await vi.waitFor(() => expect([ana, bia].map((pc) => pc.status().phase).sort()).toEqual(['remote-host', 'starting']))
    expect(world.servers.length).toBe(2)
  })

  it('turns away strangers who come through the relay, and only them', async () => {
    const ana = await setUpPc('ana', true)
    const running = await hostServer(ana)
    running.emit({ kind: 'relayed', address: RELAY_ADDRESS })
    await vi.waitFor(() => expect(github.lock()?.relayAddress).toBe(RELAY_ADDRESS))
    const enter = (playerName: string, address: string) => running.emit({ kind: 'connected', playerName, address })
    enter('bia', 'QuicStreamAddress{streamId=0}')
    enter('estranho', '26.0.0.7')
    enter('intruso', 'QuicStreamAddress{streamId=4}')
    enter('ana', 'QuicStreamAddress{streamId=8}')
    await vi.waitFor(() => expect(running.commands.filter((line) => line.startsWith('kick'))).toHaveLength(2))
    expect(running.commands.join()).toMatch(/kick intruso/)
    expect(running.commands.join()).toMatch(/kick ana/)
  })

  it('opens again without the relay mod when the server dies before the world', async () => {
    const ana = await setUpPc('ana', true)
    await ana.play('server')
    server().exit('boot-failed', false)
    await vi.waitFor(() => expect(world.servers.length).toBe(2))
    expect(ana.isRelayModRemoved()).toBe(true)
    server().play('ana')
    await stop(ana)
    expect(history()).toEqual(['ana'])
  })

  it('holds the world and the lock while GitHub is out, then delivers', async () => {
    const ana = await setUpPc('ana', true)
    await hostServer(ana)
    github.isDown = true
    void ana.session.stop()
    await ana.until('saving')
    expect(history()).toEqual([])
    github.isDown = false
    await ana.until('idle')
    expect(history()).toEqual(['ana'])
    expect(github.lock()).toBeUndefined()
  })

  it('never overwrites what another host sent after taking over', async () => {
    const ana = await setUpPc('ana', true)
    await hostServer(ana)
    await stop(ana)
    await hostServer(ana)
    github.isDown = true
    void ana.session.stop()
    await ana.until('saving')
    // Long enough for the first attempt to have failed.
    await new Promise((resolve) => setTimeout(resolve, 200))
    github.stealLock('bia')
    github.isDown = false
    await ana.until('error', 'remote-host')
    expect(history()).toEqual(['ana'])
    expect(github.violations).toEqual([])
  })

  it.each([1, 2, 3, 4, 5, 6])('survives a bad night of network failures, draw %i', async (seed) => {
    let state = seed * 7919
    const random = () => (state = (state * 48271) % 2147483647) / 2147483647
    const ana = await setUpPc('ana', true)
    await hostServer(ana)
    await stop(ana)
    const bia = await setUpPc('bia')
    const faults: Fault[] = ['offline', 'lost-answer', 'server-error']
    const played = ['ana']
    for (let round = 0; round < 6; round++) {
      const pc = random() < 0.5 ? ana : bia
      const mode: HostingMode = random() < 0.4 ? 'lan' : 'server'
      github.nextFault = () => (random() < 0.08 ? faults[Math.floor(random() * faults.length)] : undefined)
      await pc.play(mode)
      await pc.until('starting', 'error', 'remote-host', 'idle')
      if (pc.status().phase === 'starting') {
        if (mode === 'lan') {
          const game = startGame(pc)
          await pc.until('hosting')
          game.quit()
        } else {
          server().play(pc.name)
          await pc.session.stop()
        }
        played.push(pc.name)
      }
      // The network comes back before the next one plays.
      await new Promise((resolve) => setTimeout(resolve, 50))
      github.nextFault = () => undefined
      // A second stop would give up on an upload still being retried, so the night just waits for it.
      await pc.until('idle', 'error', 'remote-host')
      // What could not go up at once is delivered by the background sync, which then frees the lock.
      await vi.waitFor(() => expect([history(), github.lock()]).toEqual([played, undefined]), { timeout: 15_000 })
    }
    expect(github.violations).toEqual([])
    expect(world.open.size).toBe(0)
  })
})

describe('closing the server from another PC', { timeout: 60_000 }, () => {
  // The looks at the lock, 15 s apart in the app, happen at once; the heartbeat then races them all the time.
  beforeEach(() => {
    const real = global.setInterval
    vi.spyOn(global, 'setInterval').mockImplementation(((run: () => void, ms?: number) => real(run, Math.min(ms ?? 0, 20))) as typeof setInterval)
  })

  const seenByBia = async (bia: Pc) => {
    await bia.play('server')
    await vi.waitFor(() => expect(bia.status().host?.acceptsClose).toBe(true))
  }

  it('gives and takes the game commands as the owner chose, also while the server is open', async () => {
    const choose = (accesses: object) => github.put(COMMAND_ACCESS_FILE, accesses)
    choose({ bia: 'always', caio: 'never' })
    const ana = await setUpPc('ana', true)
    const running = await hostServer(ana)
    const enter = (playerName: string, address: string) => {
      running.emit({ kind: 'connected', playerName, address })
      running.emit({ kind: 'joined', playerName })
    }
    const access = () => running.commands.filter((command) => /^(de)?op /.test(command))
    enter('ana', '26.0.0.1')
    enter('bia', '26.0.0.7')
    enter('caio', '26.0.0.8')
    enter('davi', '26.0.0.9')
    await vi.waitFor(() => expect([...new Set(access())].sort()).toEqual(['deop caio', 'op ana', 'op bia']))

    running.commands.length = 0
    choose({ ana: 'never', bia: 'hosting' })
    await vi.waitFor(() => expect(access()).toEqual(expect.arrayContaining(['deop ana', 'deop bia'])))
  })

  it('never gives the commands to who comes through the relay', async () => {
    github.put(COMMAND_ACCESS_FILE, { bia: 'always' })
    const ana = await setUpPc('ana', true)
    const running = await hostServer(ana)
    running.emit({ kind: 'connected', playerName: 'bia', address: 'QuicStreamAddress{streamId=0}' })
    running.emit({ kind: 'connected', playerName: 'bia', address: '26.0.0.7' })
    await vi.waitFor(() => expect(running.commands).toContain('op bia'))
    expect(running.commands.filter((command) => command === 'op bia')).toHaveLength(1)
  })

  it.each(['server', 'lan'] as const)('lets an operator close a %s, saves the world and can be opened again', async (mode) => {
    github.put(SETTINGS_FILE, { operators: ['bia'] })
    const ana = await setUpPc('ana', true)
    const bia = await setUpPc('bia')
    if (mode === 'lan') await hostLan(ana)
    else await hostServer(ana)
    await seenByBia(bia)

    await bia.session.closeRemoteServer({ owner: 'amigos', name: 'mundo' }, bia.status().host!)

    await ana.until('idle')
    expect(ana.status().message).toBe('Fechado por bia')
    await bia.until('idle')
    expect(history()).toEqual(['ana'])
    expect(github.lock()).toBeUndefined()
    // The request dies with that hosting.
    await hostServer(ana)
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(ana.status().phase).toBe('hosting')
    expect(github.violations).toEqual([])
  })

  it('closes a server that is still being prepared', async () => {
    github.put(SETTINGS_FILE, { operators: ['bia'] })
    const ana = await setUpPc('ana', true)
    const bia = await setUpPc('bia')
    world.isRuntimeStuck = true
    void ana.play('server')
    await vi.waitFor(() => expect(github.lock()).toBeDefined())
    await seenByBia(bia)

    await bia.session.closeRemoteServer({ owner: 'amigos', name: 'mundo' }, bia.status().host!)

    await ana.until('idle')
    expect(ana.status().message).toBe('Fechado por bia')
    // The world this PC never sent goes up in the background, under a lock of its own that ends with it.
    await vi.waitFor(() => expect(github.lock()).toBeUndefined())
    expect(world.servers.length).toBe(0)
  })

  it('ignores whoever does not manage the group', async () => {
    const ana = await setUpPc('ana', true)
    const bia = await setUpPc('bia')
    await hostServer(ana)
    await seenByBia(bia)

    await bia.session.closeRemoteServer({ owner: 'amigos', name: 'mundo' }, bia.status().host!)
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(ana.status().phase).toBe('hosting')
    expect(bia.status().host?.closeRequestedBy).toBe('bia')
  })

  it('keeps trying to send the world when GitHub drops right after closing', async () => {
    github.put(SETTINGS_FILE, { operators: ['bia'] })
    const ana = await setUpPc('ana', true)
    const bia = await setUpPc('bia')
    const running = await hostServer(ana)
    await seenByBia(bia)
    const close = running as unknown as { stop(): Promise<void> }
    const stopping = close.stop.bind(running)
    close.stop = async () => {
      github.isDown = true
      await stopping()
    }

    await bia.session.closeRemoteServer({ owner: 'amigos', name: 'mundo' }, bia.status().host!)
    await ana.until('saving')
    await new Promise((resolve) => setTimeout(resolve, 200))
    github.isDown = false

    await ana.until('idle')
    expect(history()).toEqual(['ana'])
    expect(github.violations).toEqual([])
  })
})

describe('stopping and quitting while another PC hosts', { timeout: 60_000 }, () => {
  it.each(['server', 'lan'] as const)('never touches the %s of the one who hosts', async (mode) => {
    const ana = await setUpPc('ana', true)
    const bia = await setUpPc('bia')
    if (mode === 'lan') await hostLan(ana)
    else await hostServer(ana)
    await bia.play('server')
    await vi.waitFor(() => expect(bia.status().phase).toBe('remote-host'))

    // What "Parar e sair" in the tray runs.
    await bia.session.shutdown()

    expect(ana.status().phase).toBe('hosting')
    expect(github.lock()).toMatchObject({ login: 'ana' })
    expect(world.servers.every((server) => !server.commands.includes('stop'))).toBe(true)
    expect(github.violations).toEqual([])
  })
})

describe('cancelling the opening', { timeout: 60_000 }, () => {
  /** Hosted once, so the world is on GitHub and nothing is owed. */
  const setUpSettled = async (): Promise<Pc> => {
    const ana = await setUpPc('ana', true)
    await hostServer(ana)
    await stop(ana)
    await vi.waitFor(() => expect(github.lock()).toBeUndefined())
    return ana
  }
  const backups = async (pc: Pc) => readdir(syncPathsFor(join(root, pc.name, 'servidor')).backups).catch(() => [])

  it.each(['server', 'lan'] as const)('neither copies nor sends a world the %s never opened', async (mode) => {
    const ana = await setUpSettled()
    const [head, copies] = [github.head, await backups(ana)]
    ana.phases.length = 0

    await ana.play(mode)
    await ana.until('starting')
    expect(Boolean(ana.status().isWaitingForPlayer)).toBe(mode === 'lan')
    await stop(ana)
    expect(ana.status().isWaitingForPlayer).toBeUndefined()

    expect(ana.phases).not.toContain('saving')
    expect(await backups(ana)).toEqual(copies)
    expect(github.head).toBe(head)
    await vi.waitFor(() => expect(github.lock()).toBeUndefined())
  })

  it('still sends what an earlier session owes', async () => {
    const ana = await setUpPc('ana', true)
    await hostServer(ana)
    github.isDown = true
    void ana.session.stop()
    await ana.until('saving')
    await ana.session.stop()
    await ana.until('error')
    github.isDown = false
    await ana.play('server')
    await ana.until('starting')
    await stop(ana)
    expect(history()).toEqual(['ana'])
    expect(github.violations).toEqual([])
  })

  it('answers at once while a step is under way, and never goes back to opening', async () => {
    const ana = await setUpSettled()
    world.isRuntimeStuck = true
    void ana.play('server')
    await vi.waitFor(() => expect(github.lock()).toBeDefined())
    const stopping = ana.session.stop()
    expect(ana.status().phase).toBe('stopping')
    ana.phases.length = 0
    await stopping
    expect(ana.phases).toEqual(['idle'])
  })

  it('joins the network while the mods are prepared, and when one fails stops the other first', async () => {
    const ana = await setUpSettled()
    const untilStopped = (signal: AbortSignal) =>
      new Promise<void>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
    let isModsOver = false
    world.modsStep = (signal) => untilStopped(signal).finally(() => (isModsOver = true))
    world.networkStep = async () => {
      expect(isModsOver).toBe(false)
      throw new Error('O Radmin recusou a rede')
    }
    await ana.play('lan')
    expect(isModsOver).toBe(true)
    expect(ana.status()).toMatchObject({ phase: 'error', message: 'O Radmin recusou a rede' })
    expect(github.lock()).toBeUndefined()

    world.modsStep = world.networkStep = untilStopped
    void ana.play('lan')
    await stop(ana)
    expect(github.lock()).toBeUndefined()
  })

  it('does not wait for a GitHub that is out', async () => {
    const ana = await setUpSettled()
    await ana.play('server')
    await ana.until('starting')
    github.isHanging = true
    await stop(ana)
    github.dropConnections()
  })

  it('does not open again a server that crashed when stop came meanwhile', async () => {
    const ana = await setUpSettled()
    await ana.play('server')
    await ana.until('starting')
    const opened = world.servers.length
    let answer!: (isRejected: boolean) => void
    world.crashCheck = new Promise((resolve) => (answer = resolve))
    server().exit('boot-failed', false)
    await new Promise((resolve) => setTimeout(resolve, 20))
    const stopping = ana.session.stop()
    answer(true)
    await stopping
    await ana.until('idle')
    expect(world.servers.length).toBe(opened)
  })
})
