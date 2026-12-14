import { mkdir, mkdtemp, readFile, rm, utimes, writeFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { sharePlayerSettings } from './player-settings'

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

describe('sharePlayerSettings', () => {
  it('copies from the folder played last and keeps what it replaced', async () => {
    const root = await mkdtemp(join(tmpdir(), 'settings-'))
    const old = await gameFolder(root, 'old', 'old keys', new Date('2026-01-01'))
    const recent = await gameFolder(root, 'recent', 'my keys', new Date('2026-02-01'))

    await sharePlayerSettings([old, recent])
    expect(await optionsOf(old)).toBe('my keys')
    expect(await readFile(join(old, 'glub-glub-backup', 'options.txt'), 'utf8')).toBe('old keys')

    // A new install, even played last, only receives.
    const fresh = await gameFolder(root, 'fresh', 'defaults', new Date('2026-03-01'))
    await sharePlayerSettings([old, recent, fresh])
    expect(await optionsOf(fresh)).toBe('my keys')
    await rm(root, { recursive: true })
  })
})

describe('what the player collects', () => {
  it('is never replaced by an older copy, while settings still follow the game played last', async () => {
    const root = await mkdtemp(join(tmpdir(), 'settings-'))
    const recent = await gameFolder(root, 'recent', 'my keys', new Date('2026-02-01'))
    const old = await gameFolder(root, 'old', 'old keys', new Date('2026-01-01'))
    for (const [folder, points, at] of [[recent, 'poucos', new Date('2026-01-05')], [old, 'muitos', new Date('2026-01-20')]] as const) {
      await mkdir(join(folder, 'xaero'), { recursive: true })
      await writeFile(join(folder, 'xaero', 'points.txt'), points)
      await utimes(join(folder, 'xaero', 'points.txt'), at, at)
    }

    await sharePlayerSettings([recent, old])

    expect(await optionsOf(old)).toBe('my keys')
    expect(await readFile(join(old, 'xaero', 'points.txt'), 'utf8')).toBe('muitos')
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

    await sharePlayerSettings([played, other])
    await sharePlayerSettings([played, other])

    expect(await readFile(join(other, display), 'utf8')).toBe('setupDoneFor = "bbbb"\nvisuals = "ultra"\n')
    expect(await readdir(join(other, 'glub-glub-backup', 'config'))).toEqual(['display.toml'])
    await rm(root, { recursive: true })
  })
})
