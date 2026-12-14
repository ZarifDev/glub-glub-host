import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Script } from 'node:vm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { offlineUuid } from '../../world/carry-player-data'
import { parseGameLine } from './lan-log'
import { LAN_SCRIPT } from './lan-script'
import { linkWorld, unlinkWorld } from './lan-world-links'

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
})
