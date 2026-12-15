import { lstat, mkdir, mkdtemp, readdir, readFile, rm, rmdir, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Script } from 'node:vm'
import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listLayoutFiles } from '../../sync/world-layout'
import { backupWorld } from '../../sync/world-backup'
import { offlineUuid } from '../../world/carry-player-data'
import { parseGameLine } from './lan-log'
import { LAN_CONFIG_PATH, LAN_SCRIPT } from './lan-script'
import { LanWorld } from './lan-world'
import { bringWorldHome, bringWorldTo, findLastPlayedGame, findScriptableGames, removeWorldLinks } from './lan-world-place'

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
    const server = { getWorldData: () => ({ getLevelName: () => 'Amigos' }), isPublished: () => true, getAllLevels: () => [level] }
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
    const failed = "[01:19:17] [Server thread/ERROR] [KubeJS Server/]: glub_glub_lan.js#54: Error in 'ServerEvents.loaded': TypeError"
    expect(parseGameLine(failed)).toEqual({ kind: 'script-failed' })
    expect(parseGameLine('[01:19:17] [Server thread/INFO] [MinecraftServer/]: Ana joined the game')).toEqual({ kind: 'joined', playerName: 'Ana' })
    expect(parseGameLine('[01:19:17] [Render thread/INFO] [ChatComponent/]: [System] [CHAT] <Ana> [KubeJS Server/]: x [glub-glub-lan] open')).toBeUndefined()
    expect(parseGameLine('[01:19:17] [Server thread/INFO] [SomeMod/]: Done (1.0s)! loading')).toBeUndefined()
  })
})

describe('host identity', () => {
  const play = (isOnlineMode: boolean, isRenaming = true) => {
    const handlers: Record<string, (event: unknown) => void> = {}
    const on = (name: string) => (handler: (event: unknown) => void) => (handlers[name] = handler)
    const makeProfile = (id: string) => ({ getId: () => id, getName: () => NICK, getProperties: () => ({ putAll: () => {} }) })
    class GameProfile {
      constructor(id: string) {
        return makeProfile(id)
      }
    }
    let profile = makeProfile(ACCOUNT)
    let isOnScreen = false
    const done: string[] = []
    const server = {
      getWorldData: () => ({ getLevelName: () => 'Amigos' }),
      getSingleplayerProfile: () => profile,
      setSingleplayerProfile: (next: typeof profile) => {
        if (isRenaming) profile = next
      },
      isPublished: () => false,
      setUsesAuthentication: (isAsked: boolean) => done.push(`contas ${isAsked}`),
      getPlayer: () => ({ getGameProfile: () => profile, kick: () => done.push('kick'), tell: () => {} }),
      getPlayerList: () => ({ op: () => {} }),
      publishServer: () => done.push('open') > 0
    }
    new Script(LAN_SCRIPT).runInNewContext({
      console: { info: () => {}, error: () => {} },
      JsonIO: { read: () => ({ levelName: 'Amigos', isOnlineMode, commands: [] }) },
      Java: {
        loadClass: (name: string) => {
          if (name.endsWith('UUIDUtil')) return { createOfflinePlayerUUID: offlineUuid }
          return name.endsWith('Minecraft') ? { getInstance: () => ({ player: isOnScreen ? {} : null }) } : GameProfile
        }
      },
      ServerEvents: { loaded: on('loaded'), tick: on('tick') },
      PlayerEvents: { loggedIn: on('loggedIn') }
    })
    handlers.loaded({ server })
    const tick = () => {
      for (let count = 0; count < 10; count++) handlers.tick({ server })
    }
    tick()
    // Nothing is shared while the host's character is not on screen.
    expect(done).toEqual([])
    isOnScreen = true
    tick()
    tick()
    return { id: profile.getId(), done }
  }

  it('plays as the nick the game uses, then shares the world', () => {
    expect(play(false)).toEqual({ id: offlineUuid(NICK), done: ['contas false', 'open'] })
  })

  it('leaves the account alone where accounts identify players', () => {
    expect(play(true)).toEqual({ id: ACCOUNT, done: ['contas true', 'open'] })
  })

  it('takes the host out instead of letting them play an empty character', () => {
    expect(play(false, false).done).toEqual(['kick'])
  })
})

describe('lending the world to a game', () => {
  let world: string
  let game: string
  beforeEach(async () => {
    world = join(root, 'home', 'saves', 'Amigos')
    game = join(root, 'other')
    await mkdir(join(world, 'region'), { recursive: true })
    await writeFile(join(world, 'level.dat'), levelDat('Amigos'))
    await writeFile(join(world, 'region', 'r.0.0.mca'), 'chunks')
  })

  // Minecraft only loads a world that is a folder itself.
  const isFolder = async (path: string) => (await lstat(path)).isDirectory()
  const lent = () => join(game, 'saves', 'Amigos')

  it('gives the game the real folder, and takes back what was played there', async () => {
    await bringWorldTo(world, game)
    expect(await isFolder(lent())).toBe(true)
    await writeFile(join(lent(), 'region', 'r.0.0.mca'), 'played')
    await bringWorldHome(world)
    expect(await isFolder(world)).toBe(true)
    expect(await readFile(join(world, 'region', 'r.0.0.mca'), 'utf8')).toBe('played')
    expect(await readdir(join(game, 'saves'))).toEqual([])
    expect(await readdir(join(root, 'home', 'saves'))).toEqual(['Amigos'])
  })

  it('keeps every file in reach of the sync and the backup while away', async () => {
    await bringWorldTo(world, game)
    const files = await listLayoutFiles({ serverDir: join(root, 'server'), worldDir: world })
    expect([...files.keys()].sort()).toEqual(['world/level.dat', 'world/region/r.0.0.mca'])
    await backupWorld(world, join(root, 'backups'), new Date(), 1)
    const [backup] = await readdir(join(root, 'backups'))
    await rm(lent(), { recursive: true })
    expect(await readFile(join(root, 'backups', backup, 'world', 'region', 'r.0.0.mca'), 'utf8')).toBe('chunks')
  })

  it('passes it from one game to another, and leaves it home for the game that owns it', async () => {
    const second = join(root, 'second')
    await bringWorldTo(world, game)
    await bringWorldTo(world, second)
    expect(await readdir(join(game, 'saves'))).toEqual([])
    expect(await isFolder(join(second, 'saves', 'Amigos'))).toBe(true)
    await bringWorldTo(world, join(root, 'home'))
    expect(await isFolder(world)).toBe(true)
  })

  it('finds it after dying between the move and the shortcut', async () => {
    await bringWorldTo(world, game)
    await rmdir(world)
    await bringWorldHome(world)
    expect(await readFile(join(world, 'region', 'r.0.0.mca'), 'utf8')).toBe('chunks')
  })

  it('forgets a move that never happened', async () => {
    await writeFile(`${world}.lan.json`, JSON.stringify(lent()))
    await bringWorldHome(world)
    expect(await readdir(join(root, 'home', 'saves'))).toEqual(['Amigos'])
    expect(await readFile(join(world, 'region', 'r.0.0.mca'), 'utf8')).toBe('chunks')
  })

  it('waits for a drive that is not there instead of forgetting the world', async () => {
    await rm(world, { recursive: true })
    await writeFile(`${world}.lan.json`, JSON.stringify('Q:\\saves\\Amigos'))
    await expect(bringWorldHome(world)).rejects.toThrow('não foi achado')
    expect(await readdir(join(root, 'home', 'saves'))).toEqual(['Amigos.lan.json'])
  })

  it('takes a world deleted inside the game as gone', async () => {
    await bringWorldTo(world, game)
    await rm(lent(), { recursive: true })
    await bringWorldHome(world)
    expect(await readdir(join(root, 'home', 'saves'))).toEqual([])
  })

  it('sets an old copy of the group world aside, keeping it', async () => {
    await mkdir(lent(), { recursive: true })
    await writeFile(join(lent(), 'level.dat'), levelDat('Amigos'))
    await writeFile(join(lent(), 'velho'), 'velho')
    await bringWorldTo(world, game)
    expect(await readdir(join(game, 'saves'))).toEqual(['Amigos'])
    const [kept] = await readdir(join(game, 'Mundos antigos (Glub Glub)'))
    expect(await readFile(join(game, 'Mundos antigos (Glub Glub)', kept, 'velho'), 'utf8')).toBe('velho')
  })

  it('goes beside a different world that already has its name', async () => {
    await mkdir(lent(), { recursive: true })
    await writeFile(join(lent(), 'level.dat'), levelDat('Meu'))
    await bringWorldTo(world, game)
    expect(await isFolder(join(game, 'saves', 'Amigos (Glub Glub)'))).toBe(true)
    await bringWorldHome(world)
    expect(await readdir(join(game, 'saves'))).toEqual(['Amigos'])
  })

  it('replaces the shortcut an older version left', async () => {
    await mkdir(join(game, 'saves'), { recursive: true })
    await symlink(world, lent(), 'junction')
    await bringWorldTo(world, game)
    expect(await isFolder(lent())).toBe(true)
    await bringWorldHome(world)
    await symlink(world, lent(), 'junction')
    await removeWorldLinks(world, [game])
    expect(await readdir(join(game, 'saves'))).toEqual([])
    expect(await readFile(join(world, 'region', 'r.0.0.mca'), 'utf8')).toBe('chunks')
  })

  it('leaves out a game whose Minecraft the script was not checked on', async () => {
    const old = join(root, 'old')
    for (const [dir, jar] of [[game, 'kubejs-forge-2001.6.5-build.26.jar'], [old, 'kubejs-forge-1902.6.2-build.1.jar']]) {
      await mkdir(join(dir, 'mods'), { recursive: true })
      await writeFile(join(dir, 'mods', jar), '')
    }
    expect(await findScriptableGames([game, old])).toEqual([game])
  })

  it('picks the game played last', async () => {
    const second = join(root, 'second')
    await mkdir(join(second, 'logs'), { recursive: true })
    await writeFile(join(second, 'logs', 'latest.log'), '')
    expect(await findLastPlayedGame([game, second])).toBe(second)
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
    await writeFile(join(game, 'mods', 'kubejs-forge-2001.6.5.jar'), '')
    await writeFile(join(game, 'logs', 'latest.log'), '')
    const events: string[] = []
    const world = await LanWorld.prepare({ worldDir, gameDirs: [game], isOnlineMode: true }, (event) => events.push(event.kind))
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
      await writeFile(join(game, 'mods', 'kubejs-forge-2001.6.5.jar'), '')
    }
    let running: string[] = []
    const world = await LanWorld.prepare({ worldDir, gameDirs: [first], isOnlineMode: true, findOpenGames: async () => running }, () => {})
    expect(await readdir(join(first, 'saves'))).toEqual(['Amigos'])
    running = [later]
    await expect.poll(async () => readdir(join(later, 'saves')).catch(() => []), { timeout: 10_000 }).toEqual(['Amigos'])
    expect(await readdir(join(first, 'saves'))).toEqual([])
    await expect.poll(async () => readdir(join(later, 'kubejs', 'server_scripts')).catch(() => []), { timeout: 5_000 }).toContain('glub_glub_lan.js')
    await world.stop()
    expect(await readdir(join(later, 'saves'))).toEqual([])
    expect(await readdir(join(later, 'kubejs', 'server_scripts'))).toEqual([])
  }, 20_000)
})
