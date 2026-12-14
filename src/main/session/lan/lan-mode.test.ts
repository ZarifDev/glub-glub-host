import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Script } from 'node:vm'
import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { offlineUuid } from '../../world/carry-player-data'
import { parseGameLine } from './lan-log'
import { LAN_CONFIG_PATH, LAN_SCRIPT } from './lan-script'
import { LanWorld } from './lan-world'
import { linkWorld, removeWorldLinks, unlinkWorld } from './lan-world-links'

const NICK = 'Tetrizs'
const ACCOUNT = 'affc3b7e-4bf8-404a-bcc5-3c180e995833'

let root: string
beforeEach(async () => (root = await mkdtemp(join(tmpdir(), 'glub-lan-'))))
afterEach(() => rm(root, { recursive: true, force: true }))

describe('LAN_SCRIPT', () => {
  it('is valid JavaScript for the game to load', () => {
    expect(() => new Script(LAN_SCRIPT)).not.toThrow()
  })
})

describe('saving', () => {
  it('turns back on by itself when the app never asks', () => {
    const handlers: Record<string, (event: unknown) => void> = {}
    const on = (name: string) => (handler: (event: unknown) => void) => (handlers[name] = handler)
    const config = { levelName: 'Amigos', commands: [{ id: 1, at: Infinity, line: 'save-off' }] }
    const level = { noSave: false }
    const server = { isDedicatedServer: () => false, getWorldData: () => ({ getLevelName: () => 'Amigos' }), getAllLevels: () => [level] }
    let now = 0
    new Script(LAN_SCRIPT).runInNewContext({
      console,
      Date: { now: () => now },
      JsonIO: { read: () => config },
      Java: { loadClass: () => ({}) },
      ServerEvents: { loaded: on('loaded'), tick: on('tick') },
      PlayerEvents: { loggedIn: on('loggedIn') }
    })
    const tick = () => {
      for (let count = 0; count < 10; count++) handlers.tick({ server })
    }
    now = 1
    tick()
    expect(level.noSave).toBe(true)
    now = 60 * 60_000
    tick()
    expect(level.noSave).toBe(false)
  })
})

describe('parseGameLine', () => {
  it('reads the script, the players and nothing typed in chat', () => {
    expect(parseGameLine('[01:19:17] [Server thread/INFO] [KubeJS Server/]: glub_glub_lan.js#9: [glub-glub-lan] open\r')).toEqual({ kind: 'ready' })
    expect(parseGameLine('[01:19:17] [Server thread/INFO] [MinecraftServer/]: Ana joined the game')).toEqual({ kind: 'joined', playerName: 'Ana' })
    expect(parseGameLine('[01:19:17] [Render thread/INFO] [ChatComponent/]: [System] [CHAT] <Ana> [KubeJS Server/]: x [glub-glub-lan] open')).toBeUndefined()
    expect(parseGameLine('[01:19:17] [Server thread/INFO] [SomeMod/]: Done (1.0s)! loading')).toBeUndefined()
  })
})

describe('host identity', () => {
  it('has the game open the world as the nick, before anyone joins', () => {
    const handlers: Record<string, (event: unknown) => void> = {}
    const on = (name: string) => (handler: (event: unknown) => void) => (handlers[name] = handler)
    let profile = { name: 'Conta', uuid: ACCOUNT, getName: () => 'Conta', getProperties: () => ({ putAll: () => {} }) }
    class GameProfile {
      constructor(readonly uuid: string, readonly name: string) {}
      getName = () => this.name
      getProperties = () => ({ putAll: () => {} })
    }
    const config = { levelName: 'Amigos', hostUuid: offlineUuid(NICK), commands: [] }
    const server = {
      isDedicatedServer: () => false,
      getWorldData: () => ({ getLevelName: () => 'Amigos' }),
      getSingleplayerProfile: () => profile,
      setSingleplayerProfile: (next: typeof profile) => (profile = next)
    }
    new Script(LAN_SCRIPT).runInNewContext({
      console,
      JsonIO: { read: () => config },
      Java: { loadClass: (name: string) => (name.endsWith('UUID') ? { fromString: (value: string) => value } : GameProfile) },
      ServerEvents: { loaded: on('loaded'), tick: on('tick') },
      PlayerEvents: { loggedIn: on('loggedIn') }
    })
    handlers.loaded({ server })
    expect([profile.uuid, profile.getName()]).toEqual([offlineUuid(NICK), 'Conta'])
  })
})

describe('linkWorld', () => {
  it('shows the world in another game and takes it away without touching it', async () => {
    const world = join(root, 'home', 'saves', 'Amigos')
    const other = join(root, 'other')
    await mkdir(world, { recursive: true })
    await writeFile(join(world, 'level.dat'), 'mundo')
    const links = await linkWorld(world, [join(root, 'home'), other])
    expect(await readFile(join(other, 'saves', 'Amigos', 'level.dat'), 'utf8')).toBe('mundo')
    expect(await linkWorld(world, [other])).toEqual(links)
    await unlinkWorld(links)
    expect(await readdir(join(other, 'saves'))).toEqual([])
    expect(await readFile(join(world, 'level.dat'), 'utf8')).toBe('mundo')
  })

  it('takes an old copy of the group world out of the list, keeping it', async () => {
    const world = join(root, 'home', 'saves', 'Amigos')
    const old = join(root, 'other', 'saves', 'Amigos')
    await mkdir(world, { recursive: true })
    await mkdir(old, { recursive: true })
    await writeFile(join(world, 'level.dat'), levelDat('Amigos'))
    await writeFile(join(old, 'level.dat'), levelDat('Amigos'))
    await writeFile(join(old, 'velho'), 'velho')
    const links = await linkWorld(world, [join(root, 'other')])
    expect(await readdir(join(root, 'other', 'saves'))).toEqual(['Amigos'])
    expect(await readdir(old)).toEqual(['level.dat'])
    const [kept] = await readdir(join(root, 'other', 'Mundos antigos (Glub Glub)'))
    expect(await readFile(join(root, 'other', 'Mundos antigos (Glub Glub)', kept, 'velho'), 'utf8')).toBe('velho')
    await unlinkWorld(links)
  })

  it('takes out a shortcut left behind, and no folder of the player', async () => {
    const world = join(root, 'home', 'saves', 'Amigos')
    const game = join(root, 'other')
    await mkdir(world, { recursive: true })
    await writeFile(join(world, 'level.dat'), 'mundo')
    await linkWorld(world, [game])
    await mkdir(join(game, 'saves', 'Amigos (Glub Glub)'))
    await removeWorldLinks(world, [game])
    expect(await readdir(join(game, 'saves'))).toEqual(['Amigos (Glub Glub)'])
    expect(await readFile(join(world, 'level.dat'), 'utf8')).toBe('mundo')
  })

  it('shows the world beside a folder that already has its name', async () => {
    const world = join(root, 'home', 'saves', 'Amigos')
    const old = join(root, 'other', 'saves', 'Amigos')
    await mkdir(world, { recursive: true })
    await mkdir(old, { recursive: true })
    await writeFile(join(world, 'level.dat'), 'mundo')
    await writeFile(join(old, 'level.dat'), 'velho')
    const links = await linkWorld(world, [join(root, 'other')])
    expect(await readFile(join(root, 'other', 'saves', 'Amigos (Glub Glub)', 'level.dat'), 'utf8')).toBe('mundo')
    await unlinkWorld(links)
    expect(await readFile(join(old, 'level.dat'), 'utf8')).toBe('velho')
  })
})

// The smallest level.dat that names a world: Data { LevelName }.
function levelDat(levelName: string): Buffer {
  const text = (value: string) => Buffer.concat([Buffer.from([0, value.length]), Buffer.from(value)])
  return gzipSync(Buffer.concat([Buffer.from([10]), text(''), Buffer.from([10]), text('Data'), Buffer.from([8]), text('LevelName'), text(levelName), Buffer.from([0, 0])]))
}

describe('LanWorld', () => {
  it('closes a world that opened with the name but is not the group folder', async () => {
    const worldDir = join(root, 'home', 'saves', 'Amigos')
    const game = join(root, 'game')
    await mkdir(worldDir, { recursive: true })
    await mkdir(join(game, 'mods'), { recursive: true })
    await mkdir(join(game, 'logs'), { recursive: true })
    await writeFile(join(worldDir, 'level.dat'), levelDat('Amigos'))
    await writeFile(join(game, 'mods', 'kubejs-forge-1.jar'), '')
    await writeFile(join(game, 'logs', 'latest.log'), '')
    const events: string[] = []
    const world = await LanWorld.prepare({ worldDir, gameDirs: [game], playerName: 'Ana', isOnlineMode: true }, (event) => events.push(event.kind))
    // Nothing holds the group world's lock, so the one that opened is another folder.
    await writeFile(join(game, 'logs', 'latest.log'), '[01:19:17] [Server thread/INFO] [KubeJS Server/]: glub_glub_lan.js#9: [glub-glub-lan] open\n')
    await expect.poll(async () => readFile(join(game, ...LAN_CONFIG_PATH), 'utf8'), { timeout: 5_000 }).toContain('wrong-world')
    expect(events).toEqual([])
    await world.stop()
  })

  it('takes in a game opened only after LAN was asked for', async () => {
    const worldDir = join(root, 'home', 'saves', 'Amigos')
    const [first, later] = [join(root, 'first'), join(root, 'later')]
    await mkdir(worldDir, { recursive: true })
    await writeFile(join(worldDir, 'level.dat'), levelDat('Amigos'))
    for (const game of [first, later]) {
      await mkdir(join(game, 'mods'), { recursive: true })
      await writeFile(join(game, 'mods', 'kubejs-forge-1.jar'), '')
    }
    const world = await LanWorld.prepare({ worldDir, gameDirs: [first], playerName: 'Ana', isOnlineMode: true, findOpenGames: async () => [later] }, () => {})
    await expect.poll(async () => readdir(join(later, 'saves')).catch(() => []), { timeout: 10_000 }).toEqual(['Amigos'])
    await expect.poll(async () => readdir(join(later, 'kubejs', 'server_scripts')).catch(() => []), { timeout: 5_000 }).toContain('glub_glub_lan.js')
    await world.stop()
    expect(await readdir(join(later, 'saves'))).toEqual([])
    expect(await readdir(join(later, 'kubejs', 'server_scripts'))).toEqual([])
  }, 20_000)
})
