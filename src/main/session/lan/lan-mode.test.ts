import { lstat, mkdir, mkdtemp, readdir, readFile, rm, rmdir, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { connect } from 'node:net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listLayoutFiles } from '../../sync/world-layout'
import { DEFAULT_SERVER_OPTIONS } from '../../../shared/initial-states'
import * as worldLock from '../../world/world-lock'
import { backupWorld } from '../../sync/world-backup'
import { MINECRAFT_PORT } from '../minecraft/server-files'
import { GameLogTail, parseGameLine } from './lan-log'
import { folderKey } from '../../storage/folder-key'
import { startLanAgent, type LanGame, type StartLanAgent } from './lan-agent'
import { LanWorld } from './lan-world'
import { bringWorldHome, bringWorldTo, findLastPlayedGame, removeWorldLinks } from './lan-world-place'

const attachCommands = vi.hoisted(() => [] as string[][])
const renameFolder = vi.hoisted(() => vi.fn<typeof import('node:fs/promises').rename>())
vi.mock('node:fs/promises', async (original) => {
  const files = await original<typeof import('node:fs/promises')>()
  return { ...files, rename: renameFolder.mockImplementation(files.rename) }
})
const attachJavas = vi.hoisted(() => [] as string[])
vi.mock('node:child_process', () => ({
  execFile: (file: string, args: string[], _options: object, done: (error: null) => void) => {
    attachJavas.push(file)
    attachCommands.push(args)
    done(null)
  }
}))
vi.mock('../../mods/running-games', () => ({ listOpenGames: async () => [{ pid: 7, java: 'C:\\java\\bin\\javaw.exe', startedAt: 0 }] }))

/** Stands for the agent: what the app sends is kept, and the test speaks for the game. */
const fakeAgent = (connected: () => string[] = () => []) => {
  const agent = { sent: [] as string[], offers: [] as string[], say: (_line: string, _game?: LanGame) => {} }
  const start: StartLanAgent = async (_config, onLine) => {
    agent.say = onLine
    return { send: (line, folder) => (line.startsWith('offer\t') ? agent.offers.push(`${folder} ${line.split('\t')[1]}`) : agent.sent.push(line)), attach: async () => {}, attachOpenGames: async () => {}, connectedGames: () => new Set(connected().map(folderKey)), close: () => {} }
  }
  return { agent, start }
}

let root: string
beforeEach(async () => (root = await mkdtemp(join(tmpdir(), 'glub-lan-'))))
afterEach(() => rm(root, { recursive: true, force: true }))

describe('parseGameLine', () => {
  it('skips oversized mod output and resumes on the next complete server line', async () => {
    await mkdir(join(root, 'logs'))
    const log = join(root, 'logs', 'latest.log')
    const tail = new GameLogTail(root)
    const dump = 'x'.repeat(200_000)
    const joined = '[20:41:00] [Server thread/INFO] [MinecraftServer/]: Ana joined the game'
    await writeFile(log, dump)
    expect(await tail.read()).toEqual([])
    await writeFile(log, joined + '\n' + joined + '\n', { flag: 'a' })
    expect(await tail.read()).toEqual([{ gameDir: root, event: { kind: 'joined', playerName: 'Ana' } }])
  })

  it('reports new server delays without copying chat or old warnings', async () => {
    const warning = "Can't keep up! Is the server overloaded? Running 3000ms or 60 ticks behind"
    const line = `[20:41:00] [Server thread/WARN] [minecraft/MinecraftServer]: ${warning}\n`
    await mkdir(join(root, 'logs'))
    const log = join(root, 'logs', 'latest.log')
    await writeFile(log, line)
    const tail = new GameLogTail(root)
    await tail.skipToEnd()
    await writeFile(log, line + `[20:41:01] [Render thread/INFO]: [CHAT] ${warning}\n` + line)
    expect(await tail.read()).toEqual([{ gameDir: root, event: { kind: 'tick-delay', millis: 3000, ticks: 60 } }])
  })

  it('reads who comes and goes, and nothing typed in chat', () => {
    expect(parseGameLine('[01:19:17] [Server thread/INFO] [MinecraftServer/]: Ana joined the game')).toEqual({ kind: 'joined', playerName: 'Ana' })
    expect(parseGameLine('[01:19:17] [Render thread/INFO] [ChatComponent/]: [System] [CHAT] <Ana> Bia joined the game')).toBeUndefined()
    expect(parseGameLine('[01:19:17] [Server thread/INFO] [SomeMod/]: Done (1.0s)! loading')).toBeUndefined()
  })
})

describe('the socket the games talk to', () => {
  it('tells the config only to who knows the token, then passes lines both ways', async () => {
    const heard: string[] = []
    let host: LanGame | undefined
    await writeFile(join(root, 'agente.jar'), 'jar')
    const agent = await startLanAgent(join(root, 'agente.jar'), join(root, 'cache'), 'attacher')('config\tAmigos', (line, game) => {
      host = game
      heard.push(line)
    })
    await agent.attachOpenGames()
    await agent.attachOpenGames()
    expect(attachCommands).toHaveLength(1)
    // The port and the token only ever travel to the game, on the command that loads the agent.
    const [port, token] = attachCommands[0].at(-1)!.split(';')
    const stranger = connect(Number(port), '127.0.0.1')
    stranger.write('outro\nopen\n')
    await new Promise((resolve) => stranger.on('close', resolve).on('error', resolve))
    const game = connect(Number(port), '127.0.0.1')
    const received: string[] = []
    game.on('data', (data) => received.push(data.toString()))
    game.write(`${token}\nopen\n`)
    await expect.poll(() => heard).toEqual(['open'])
    expect(host?.pid).toBe(7)
    agent.send('watch-load')
    await expect.poll(() => received.join('')).toBe('config\tAmigos\nwatch-load\n')
    game.write('game\tC:\\jogo\t\n')
    await expect.poll(() => agent.connectedGames()).toEqual(new Set([folderKey('C:\\jogo')]))
    agent.close()
  })

  it('reaches a game whose Java cannot attach with the app\'s own', async () => {
    await writeFile(join(root, 'agente.jar'), 'jar')
    const agent = await startLanAgent(join(root, 'agente.jar'), join(root, 'cache'), 'C:\\app\\attacher\\bin\\java.exe')('config', () => {})
    attachJavas.length = 0
    await agent.attachOpenGames()
    expect(attachJavas).toEqual(['C:\\app\\attacher\\bin\\java.exe'])
    agent.close()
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

  it('brings the latest region back after Forge briefly blocks the rename', async () => {
    await bringWorldTo(world, game)
    await writeFile(join(lent(), 'region', 'r.0.0.mca'), 'played')
    renameFolder.mockRejectedValueOnce(Object.assign(new Error('busy'), { code: 'EPERM' }))
    await bringWorldHome(world)
    expect(await isFolder(world)).toBe(true)
    expect(await readFile(join(world, 'region', 'r.0.0.mca'), 'utf8')).toBe('played')
    expect(await readdir(join(game, 'saves'))).toEqual([])
  })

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

const NOTHING_CHOSEN = ['', '', '', '']

describe('LanWorld', () => {
  it.each([
    [undefined, NOTHING_CHOSEN],
    [{ ...DEFAULT_SERVER_OPTIONS, viewDistance: 7, simulationDistance: 4, areDistancesChosen: true }, NOTHING_CHOSEN],
    [{ ...DEFAULT_SERVER_OPTIONS, chosenProperties: { 'allow-flight': 'false', 'spawn-animals': 'false', 'allow-nether': 'false' } }, ['false', '', '', 'false']],
    [{ ...DEFAULT_SERVER_OPTIONS, chosenProperties: { 'player-idle-timeout': '5\tx' } }, NOTHING_CHOSEN],
    [{ ...DEFAULT_SERVER_OPTIONS, isLanSimulationAdaptive: true }, NOTHING_CHOSEN, 'adaptive-simulation 4'],
    [{ ...DEFAULT_SERVER_OPTIONS, isLanTerrainPrefetchEnabled: true }, NOTHING_CHOSEN, 'prefetch-terrain']
  ] as const)('leaves what the host sets in the game alone once the group world opens (%j)', async (options, rules, ...tuning) => {
    const worldDir = join(root, 'home', 'saves', 'Amigos')
    const game = join(root, 'game')
    await mkdir(worldDir, { recursive: true })
    await mkdir(join(game, 'mods'), { recursive: true })
    await writeFile(join(worldDir, 'level.dat'), levelDat('Amigos'))
    const { agent, start } = fakeAgent(() => [game])
    const startAgent = vi.fn(start)
    const world = await LanWorld.prepare({ playerLimit: '20', mayHostUseCommands: true, worldDir, gameNames: 'names', gameDirs: [game], isOnlineMode: true, options, startAgent }, () => {})
    const lock = vi.spyOn(worldLock, 'isWorldOpen').mockResolvedValue(true)
    try {
      expect(startAgent.mock.calls[0][0]).toBe('names\n' + ['config', 'Amigos', true, options?.isPvpAllowed ?? '', MINECRAFT_PORT, true, '20', ...rules].join('\t'))
      expect(agent.sent).toEqual([])
      agent.say('open')
      await expect.poll(() => agent.sent).toEqual(['watch-load', ...tuning])
    } finally {
      lock.mockRestore()
      await world.stop()
    }
  })

  it.each(['Prism', 'official'])('tunes only the game hosting the world in %s', async (launcher) => {
    const worldDir = join(root, 'home', 'saves', 'Amigos')
    const prism = join(root, 'PrismLauncher', 'instances', 'Meu pack', '.minecraft')
    const official = join(root, '.minecraft')
    const [host, other] = launcher === 'Prism' ? [prism, official] : [official, prism]
    await mkdir(worldDir, { recursive: true })
    await writeFile(join(worldDir, 'level.dat'), levelDat('Amigos'))
    for (const dir of [host, other]) await mkdir(join(dir, 'mods'), { recursive: true })
    const { agent, start } = fakeAgent(() => [host])
    const options = { ...DEFAULT_SERVER_OPTIONS, isLanTerrainPrefetchEnabled: true }
    const events: string[] = []
    const world = await LanWorld.prepare({ playerLimit: '20', mayHostUseCommands: true, worldDir, gameNames: 'names', gameDirs: [host, other], isOnlineMode: true, options, startAgent: start }, (event) => events.push(event.kind))
    const lock = vi.spyOn(worldLock, 'isWorldOpen').mockResolvedValue(true)
    const commands: string[] = []
    const unrelated = vi.fn()
    try {
      agent.say('open', { folders: [folderKey(other)], send: unrelated })
      expect(world.diagnosticPid).toBeUndefined()
      const hosting: LanGame = { pid: 123, folders: [folderKey(host)], send: (line) => commands.push(line) }
      agent.say('open', hosting)
      await expect.poll(() => commands).toEqual(['watch-load', 'prefetch-terrain'])
      expect(world.diagnosticPid).toBe(hosting.pid)
      agent.say('hidden', { folders: [folderKey(other)], send: unrelated })
      expect(world.isGameHidden).toBe(false)
      agent.say('hidden', hosting)
      expect(world.isGameHidden).toBe(true)
      agent.say('shown', hosting)
      expect(world.isGameHidden).toBe(false)
      const receive = vi.fn()
      const unsubscribe = world.observeTicks(60, receive)
      expect(commands.at(-1)).toBe('measure-ticks 60')
      agent.say('ticks\t0\t1', { folders: [folderKey(other)], send: unrelated })
      agent.say('ticks\t2\t3000000', hosting)
      expect(receive).toHaveBeenCalledWith([3000000], 2)
      unsubscribe()
      agent.say('ticks\t0\t1', hosting)
      expect(receive).toHaveBeenCalledTimes(1)
      agent.say('load\t72\t170\ttrue\t7\t4', hosting)
      expect(world.isOverloaded).toBe(true)
      agent.say('load\t25\t1\tfalse\t7\t4', { folders: [folderKey(other)], send: unrelated })
      expect(world.isOverloaded).toBe(true)
      agent.say('load\t25\t1\tfalse\t7\t4', hosting)
      expect(world.isOverloaded).toBe(false)
      agent.say('saved', { folders: [folderKey(other)], send: unrelated })
      agent.say('failed', { folders: [folderKey(host)], send: unrelated })
      agent.say('saved', hosting)
      expect(events).toEqual(['ready', 'game-window', 'game-window'])
      expect(unrelated).not.toHaveBeenCalled()
      expect(agent.sent).toEqual([])
    } finally {
      lock.mockRestore()
      await world.stop()
    }
  })

  it('closes a world that opened with the name but is not the group folder', async () => {
    const worldDir = join(root, 'home', 'saves', 'Amigos')
    const game = join(root, 'game')
    await mkdir(worldDir, { recursive: true })
    await mkdir(join(game, 'mods'), { recursive: true })
    await mkdir(join(game, 'logs'), { recursive: true })
    await writeFile(join(worldDir, 'level.dat'), levelDat('Amigos'))
    await writeFile(join(game, 'logs', 'latest.log'), '')
    const events: string[] = []
    const { agent, start } = fakeAgent(() => [game])
    const world = await LanWorld.prepare({ playerLimit: '20', mayHostUseCommands: true, worldDir, gameNames: 'names', gameDirs: [game], isOnlineMode: true, startAgent: start }, (event) => events.push(event.kind))
    // Nothing holds the group world's lock, so the one that opened is another folder.
    agent.say('open')
    await expect.poll(() => agent.sent).toEqual(['wrong-world'])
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
    }
    let running: string[] = []
    let connected: string[] = []
    let reached: string[] = []
    const findOpenGames = async (dirs: string[] = []) => {
      reached = dirs
      return running
    }
    const onWorldListed = vi.fn()
    const { agent, start } = fakeAgent(() => connected)
    const world = await LanWorld.prepare({ playerLimit: '20', mayHostUseCommands: true, worldDir, gameNames: 'names', gameDirs: [first], isOnlineMode: true, startAgent: start, findOpenGames, onWorldListed }, () => {})
    expect(world.isListed).toBe(false)
    expect(onWorldListed).not.toHaveBeenCalled()
    // Without the agent in a game, opening the world would give the host another character.
    expect(await readdir(join(first, 'saves')).catch(() => [])).toEqual([])
    connected = [first]
    await expect.poll(async () => readdir(join(first, 'saves')).catch(() => []), { timeout: 10_000 }).toEqual(['Amigos'])
    running = [later]
    connected = [first, later]
    await expect.poll(async () => readdir(join(later, 'saves')).catch(() => []), { timeout: 10_000 }).toEqual(['Amigos'])
    expect(await readdir(join(first, 'saves'))).toEqual([])
    // A launcher may not tell the game's folder: the app hears it from the agent.
    expect(reached).toContain(folderKey(later))
    await expect.poll(() => onWorldListed).toHaveBeenCalledTimes(2)
    // The first game stops showing it before the other one does.
    await expect.poll(() => agent.offers).toEqual([`${first} Amigos`, `${first} `, `${later} Amigos`])
    expect(world.isListed).toBe(true)
    await world.stop()
    expect(await readdir(join(later, 'saves'))).toEqual([])
  }, 20_000)
})
