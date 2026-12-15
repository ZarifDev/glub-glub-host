import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { backupSettings, KEPT_AGE_MS, KEPT_COPIES, pruneSettingsBackups } from './settings-backups'

let game: string
const backup = (...parts: string[]) => join(game, 'glub-glub-backup', ...parts)
const later = Date.now() + 2 * KEPT_AGE_MS
const make = async (path: string) => {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, 'x')
}
const times = Array.from({ length: KEPT_COPIES + 3 }, (_, index) => 1_734_000_000_000 + index)

beforeEach(async () => {
  game = await mkdtemp(join(tmpdir(), 'backups-'))
})

afterEach(() => rm(game, { recursive: true, force: true }))

it('refuses a backup folder redirected to the live settings', async () => {
  await make(join(game, 'config', 'keys'))
  await mkdir(backup())
  await symlink(join(game, 'config'), backup('config'), 'junction')
  await expect(backupSettings(join(game, 'config', 'keys'), game, join('config', 'keys'))).rejects.toThrow()
  expect(await readdir(join(game, 'config'))).toEqual(['keys'])
})

it('keeps distinct settings even with equal sizes and reuses earlier copies', async () => {
  const file = 'options.txt'
  const source = join(game, file)
  for (const value of ['abc', 'def', 'abc', 'def', 'ghi']) {
    await writeFile(source, value)
    await backupSettings(source, game, file)
  }
  const copies = await readdir(backup())
  expect(await readFile(backup(file), 'utf8')).toBe('abc')
  expect((await Promise.all(copies.map(name => readFile(backup(name), 'utf8')))).sort()).toEqual(['abc', 'def', 'ghi'])
})

it('recognizes existing waypoint backups without crossing folders', async () => {
  const file = 'waypoints.txt'
  const source = join(game, file)
  await make(source)
  const saved = file + '.' + times[0]
  await make(backup('marks', saved))
  await backupSettings(source, game, join('marks', file))
  await backupSettings(source, game, join('other', file))
  expect(await readdir(backup('marks'))).toEqual([saved])
  expect(await readdir(backup('other'))).toEqual([file])
})

it('keeps the first copy and the newest of each file, and drops the rest', async () => {
  await make(backup('options.txt'))
  for (const time of times) await make(backup(`options.txt.${time}`))
  for (const time of times) await make(backup('marks', 'xaero', `waypoints.txt.${time}`))
  await pruneSettingsBackups(game, later)
  const newest = times.slice(-KEPT_COPIES).map((time) => `options.txt.${time}`)
  expect((await readdir(backup())).filter((name) => name.startsWith('options')).sort()).toEqual(['options.txt', ...newest].sort())
  expect(await readdir(backup('marks', 'xaero'))).toHaveLength(KEPT_COPIES)
})

it('removes nothing from the last week, a lone copy or what a merge moved aside', async () => {
  for (const time of times) await make(backup(`options.txt.${time}`))
  await make(backup('servers.dat.1734000000000'))
  for (const time of times) await make(backup('unified-1734000000000', 'xaero', `w.txt.${time}`))
  expect(await pruneSettingsBackups(game)).toEqual([])
  expect(await pruneSettingsBackups(game, later)).toHaveLength(times.length - KEPT_COPIES)
  expect(await readdir(backup())).toContain('servers.dat.1734000000000')
  expect(await readdir(backup('unified-1734000000000', 'xaero'))).toHaveLength(times.length)
})

it('clears an old cut-short copy and does nothing without a backup folder', async () => {
  await make(backup('options.txt.1734000000000.partial'))
  expect(await pruneSettingsBackups(game, later)).toHaveLength(1)
  await rm(backup(), { recursive: true })
  expect(await pruneSettingsBackups(game, later)).toEqual([])
})

it('keeps unique old settings and leaves all copies while busy', async () => {
  for (const time of times) await make(backup('options.txt.' + time))
  const unique = backup('options.txt.' + times[0])
  await writeFile(unique, 'only copy')
  expect(await pruneSettingsBackups(game, later, () => true)).toEqual([])
  await pruneSettingsBackups(game, later)
  expect(await readdir(backup())).toContain('options.txt.' + times[0])
})
