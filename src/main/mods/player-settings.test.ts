import { mkdir, mkdtemp, readFile, rm, stat, utimes, writeFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SettingsMemory } from './settings-memory'
import { isStampedWith, readSettingsStamp, sharePlayerSettings, stampSettings } from './player-settings'

async function gameFolder(root: string, name: string, options: string, playedAt?: Date): Promise<string> {
  const folder = join(root, name)
  await mkdir(join(folder, 'logs'), { recursive: true })
  await writeFile(join(folder, 'options.txt'), options)
  if (playedAt) {
    await writeFile(join(folder, 'logs', 'latest.log'), '')
    await utimes(join(folder, 'logs', 'latest.log'), playedAt, playedAt)
  }
  return folder
}

const optionsOf = (folder: string) => readFile(join(folder, 'options.txt'), 'utf8')

const NAMES = { worlds: ['Amigos'], serverName: 'Amigos (Glub Glub)' }

describe('sharePlayerSettings', () => {
  it('prefers a played world over a newer launcher menu and pauses when the game opens', async () => {
    const root = await mkdtemp(join(tmpdir(), 'settings-'))
    try {
      const prism = await gameFolder(root, 'prism', 'custom', new Date())
      const curse = await gameFolder(root, 'curse', 'preset', new Date())
      await writeFile(join(prism, 'logs', 'latest.log'), 'Loaded 1195 advancements')
      await writeFile(join(curse, 'logs', 'latest.log'), 'DiscordRpc: Connecting to service')
      await mkdir(join(prism, 'shaderpacks'))
      await writeFile(join(prism, 'shaderpacks', 'pack.zip.txt'), 'low')
      await writeFile(join(prism, 'shaderpacks', 'pack.zip'), 'binary')
      expect(await sharePlayerSettings([curse, prism], NAMES, async () => true)).toBe(false)
      expect(await optionsOf(curse)).toBe('preset')
      await sharePlayerSettings([curse, prism], NAMES)
      expect(await optionsOf(curse)).toBe('custom')
      expect(await readdir(join(curse, 'shaderpacks'))).toEqual(['pack.zip.txt'])
    } finally {
      await rm(root, { recursive: true })
    }
  })

  it('copies from the folder played last and leaves no copy of what it replaced', async () => {
    const root = await mkdtemp(join(tmpdir(), 'settings-'))
    const old = await gameFolder(root, 'old', 'old keys', new Date('2026-01-01'))
    const recent = await gameFolder(root, 'recent', 'my keys', new Date('2026-02-01'))

    await sharePlayerSettings([old, recent], NAMES)
    expect(await optionsOf(old)).toBe('my keys')
    expect(await readdir(old)).not.toContain('glub-glub-backup')

    // A new install, even played last, only receives.
    const fresh = await gameFolder(root, 'fresh', 'defaults', new Date('2026-03-01'))
    await sharePlayerSettings([old, recent, fresh], NAMES)
    expect(await optionsOf(fresh)).toBe('my keys')
    await rm(root, { recursive: true })
  })
})

describe('the stamp of settings already shared', () => {
  it('holds until a game is played, the pack brings other settings or a folder joins', async () => {
    const root = await mkdtemp(join(tmpdir(), 'settings-'))
    const prism = await gameFolder(root, 'prism', 'keys', new Date('2026-01-01'))
    const curse = await gameFolder(root, 'curse', 'keys')
    const isShared = async (dirs: string[], pack: string) => isStampedWith(await readSettingsStamp(dirs, pack), dirs)
    // Left by an older version.
    await sharePlayerSettings([prism, curse], NAMES)
    expect(await isShared([prism, curse], 'pack')).toBe(false)
    await stampSettings(await readSettingsStamp([prism, curse], 'pack'), [prism, curse])
    expect(await isShared([curse, prism], 'pack')).toBe(true)
    expect(await isShared([prism, curse], 'newer pack')).toBe(false)
    expect(await isShared([prism, curse, await gameFolder(root, 'fresh', 'defaults')], 'pack')).toBe(false)
    await utimes(join(prism, 'logs', 'latest.log'), new Date(), new Date())
    expect(await isShared([prism, curse], 'pack')).toBe(false)
    await rm(root, { recursive: true })
  })
})

describe('what the player collects', () => {
  it('has waypoints reaching every folder before the maps, which take minutes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'settings-'))
    const played = await gameFolder(root, 'played', 'keys', new Date())
    const others = [await gameFolder(root, 'first', 'old'), await gameFolder(root, 'second', 'old')]
    for (const folder of ['minimap', 'world-map']) {
      await mkdir(join(played, 'xaero', folder), { recursive: true })
      await writeFile(join(played, 'xaero', folder, 'mine.txt'), folder)
    }
    // Two files in each of the two folders, and then a game opens.
    let asked = 0
    expect(await sharePlayerSettings([played, ...others], NAMES, async () => ++asked > 4)).toBe(false)
    for (const folder of others) {
      expect(await optionsOf(folder)).toBe('keys')
      expect(await readFile(join(folder, 'xaero', 'minimap', 'mine.txt'), 'utf8')).toBe('minimap')
      await expect(stat(join(folder, 'xaero', 'world-map'))).rejects.toThrow()
    }
    await rm(root, { recursive: true })
  })

  it('includes what any mod keeps of the server, without knowing the mod', async () => {
    const root = await mkdtemp(join(tmpdir(), 'settings-'))
    const played = await gameFolder(root, 'played', 'keys', new Date())
    const other = await gameFolder(root, 'other', 'old')
    const point = join('mod-desconhecido', 'servidores', 'localhost_25565', 'pontos.txt')
    const single = join('outro-mod', 'Amigos (Glub Glub).points')
    const ownBackup = join('local', 'mod', 'config_backup', 'velho.txt')
    for (const file of [point, single, ownBackup, join('mod-desconhecido', 'outro-servidor', 'pontos.txt'), join('algum-cache', 'localhost', 'a.bin')]) {
      await mkdir(join(played, file, '..'), { recursive: true })
      await writeFile(join(played, file), 'meu')
    }
    await sharePlayerSettings([played, other], NAMES)
    expect(await readFile(join(other, point), 'utf8')).toBe('meu')
    expect(await readFile(join(other, single), 'utf8')).toBe('meu')
    expect(await readdir(join(other, 'mod-desconhecido'))).toEqual(['servidores'])
    await expect(stat(join(other, 'algum-cache'))).rejects.toThrow()
    await expect(stat(join(other, ownBackup))).rejects.toThrow()
    await rm(root, { recursive: true })
  })

  it('is put together when both folders were played, so no mark is lost', async () => {
    const root = await mkdtemp(join(tmpdir(), 'settings-'))
    const played = await gameFolder(root, 'played', 'keys', new Date('2026-02-02'))
    const other = await gameFolder(root, 'other', 'keys', new Date('2026-02-01'))
    const marks = join('xaero', 'minimap', 'Multiplayer_localhost', 'dim%0', 'mw$1_1.txt')
    for (const [folder, name, at] of [[played, 'casa', new Date('2026-02-02')], [other, 'mina', new Date('2026-02-01')]] as const) {
      await mkdir(join(folder, marks, '..'), { recursive: true })
      await writeFile(join(folder, marks), `waypoint:${name}:A:1:2:3\n`)
      await utimes(join(folder, marks), at, at)
    }
    await sharePlayerSettings([played, other], NAMES)
    const kept = await readFile(join(other, marks), 'utf8')
    for (const name of ['casa', 'mina']) expect(kept).toContain(`waypoint:${name}:`)
    await rm(root, { recursive: true })
  })

  it('is never replaced by an older copy, while settings still follow the game played last', async () => {
    const root = await mkdtemp(join(tmpdir(), 'settings-'))
    const recent = await gameFolder(root, 'recent', 'my keys', new Date('2026-02-01'))
    const old = await gameFolder(root, 'old', 'old keys', new Date('2026-01-01'))
    for (const [folder, points, at] of [[recent, 'poucos', new Date('2026-01-05')], [old, 'muitos', new Date('2026-01-20')]] as const) {
      await mkdir(join(folder, 'xaero'), { recursive: true })
      await writeFile(join(folder, 'xaero', 'points.txt'), points)
      await utimes(join(folder, 'xaero', 'points.txt'), at, at)
    }

    await sharePlayerSettings([recent, old], NAMES)

    expect(await optionsOf(old)).toBe('my keys')
    expect(await readFile(join(old, 'xaero', 'points.txt'), 'utf8')).toBe('muitos')
    await rm(root, { recursive: true })
  })
})

describe('files that only differ in date', () => {
  it('are dated alike, so the next pass does not read them, but a map never looks older', async () => {
    const root = await mkdtemp(join(tmpdir(), 'settings-'))
    const played = await gameFolder(root, 'played', 'my keys', new Date('2026-02-01'))
    const other = await gameFolder(root, 'other', 'my keys', new Date('2026-01-01'))
    const [setting, map] = [join('config', 'a.toml'), join('xaero', 'map.zip')]
    for (const [folder, at] of [[played, new Date('2026-01-05')], [other, new Date('2026-01-20')]] as const) {
      for (const file of [setting, map]) {
        await mkdir(join(folder, file, '..'), { recursive: true })
        await writeFile(join(folder, file), 'same')
        await utimes(join(folder, file), at, at)
      }
    }

    await sharePlayerSettings([played, other], NAMES)

    expect((await stat(join(other, setting))).mtime).toEqual(new Date('2026-01-05'))
    expect((await stat(join(other, map))).mtime).toEqual(new Date('2026-01-20'))
    await rm(root, { recursive: true })
  })
})

describe('a setup made in one game', () => {
  it('stays made there after the settings of another arrive, pass after pass', async () => {
    const root = await mkdtemp(join(tmpdir(), 'settings-'))
    const played = await gameFolder(root, 'played', 'my keys', new Date('2026-02-01'))
    const other = await gameFolder(root, 'other', 'old keys', new Date('2026-01-01'))
    const display = join('config', 'display.toml')
    for (const [folder, mark, look] of [[played, 'aaaa', 'ultra'], [other, 'bbbb', 'low']]) {
      await mkdir(join(folder, 'config'), { recursive: true })
      await writeFile(join(folder, display), 'setupDoneFor = "' + mark + '"\nvisuals = "' + look + '"\n')
    }

    await sharePlayerSettings([played, other], NAMES)
    await sharePlayerSettings([played, other], NAMES)

    expect(await readFile(join(other, display), 'utf8')).toBe('setupDoneFor = "bbbb"\nvisuals = "ultra"\n')
    await rm(root, { recursive: true })
  })
})

describe('what was already the same everywhere', () => {
  it('is not looked for again, but what changed is, and so is a folder played meanwhile', async () => {
    const root = await mkdtemp(join(tmpdir(), 'settings-'))
    const folders = [await gameFolder(root, 'played', 'keys', new Date('2026-02-01')), await gameFolder(root, 'first', 'old'), await gameFolder(root, 'second', 'old')]
    const [played, first, second] = folders
    const [still, moving] = [join('config', 'still.toml'), join('config', 'moving.toml')]
    await mkdir(join(played, 'config'))
    await writeFile(join(played, still), 'a')
    await writeFile(join(played, moving), 'a')
    const share = async (isGameRunning?: () => Promise<boolean>) => {
      const stamp = await readSettingsStamp(folders, 'pack')
      const memory = await SettingsMemory.load(join(root, 'memory.json'), stamp)
      const isDone = await sharePlayerSettings(folders, NAMES, isGameRunning, memory)
      if (!isDone) return
      await stampSettings(stamp, folders)
      await memory.save()
    }
    const playAt = (folder: string, day: string) => writeFile(join(folder, 'logs', 'latest.log'), '').then(() => utimes(join(folder, 'logs', 'latest.log'), new Date(day), new Date(day)))
    const read = (folder: string, file: string) => readFile(join(folder, file), 'utf8')
    await share()
    expect(await read(second, still)).toBe('a')

    // Changed by hand where nobody played: noticed only if that folder was looked at.
    await writeFile(join(first, still), 'by hand')
    await writeFile(join(played, moving), 'bb')
    await playAt(played, '2026-02-02')
    await share()
    for (const folder of [first, second]) expect(await read(folder, moving)).toBe('bb')
    expect(await read(first, still)).toBe('by hand')

    // Stopped with only one folder done, the next to be played still brings the others to the same.
    await writeFile(join(played, moving), 'ccc')
    await playAt(played, '2026-02-03')
    let asked = 0
    await share(async () => ++asked > 1)
    expect(await read(second, moving)).toBe('bb')
    await playAt(second, '2026-02-04')
    await share()
    for (const folder of folders) expect(await read(folder, moving)).toBe('bb')

    await writeFile(join(first, still), 'by hand')
    await playAt(first, '2026-02-05')
    await playAt(second, '2026-02-06')
    await share()
    expect(await read(first, still)).toBe('a')
    await rm(root, { recursive: true })
  })
})
