import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { backupWorld, keepNewestBackups } from './world-backup'
import { MIN_AGE_MS, WORK_MARKER } from '../storage/work-folder'

describe('a backup cut short', () => {
  it('only removes old marked partial copies without a session lock', async () => {
    const root = await mkdtemp(join(tmpdir(), 'backup-'))
    try {
      const world = join(root, 'world')
      const backups = join(root, 'backups')
      await mkdir(world)
      await writeFile(join(world, 'level.dat'), 'world')
      const interrupted = '2026-01-01T00-00-00.partial'
      const personal = '2026-01-02T00-00-00.partial'
      const locked = '2026-01-03T00-00-00.partial'
      for (const name of [interrupted, personal, locked]) {
        const dir = join(backups, name)
        await mkdir(join(dir, 'world'), { recursive: true })
        if (name !== personal) await writeFile(join(dir, WORK_MARKER), '')
        if (name === locked) await writeFile(join(dir, 'world', 'session.lock'), 'lock')
      }
      await backupWorld(world, backups, new Date(), 1)
      expect(await readdir(backups)).toContain(interrupted)
      await backupWorld(world, backups, new Date(Date.now() + 2 * MIN_AGE_MS), 1)
      expect((await readdir(backups)).filter((name) => name.endsWith('.partial')).sort()).toEqual([personal, locked])
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('neither counts as a backup nor pushes a whole one out', async () => {
    const root = await mkdtemp(join(tmpdir(), 'backup-'))
    const world = join(root, 'world')
    const backups = join(root, 'backups')
    await mkdir(world)
    await writeFile(join(world, 'level.dat'), 'x')
    await mkdir(join(backups, '2030-01-01T00-00-00.partial'), { recursive: true })

    await backupWorld(world, backups, new Date('2026-01-01T00:00:00Z'), 1)

    expect(await readdir(backups)).toEqual(['2026-01-01T00-00-00'])
    await rm(root, { recursive: true, force: true })
  })
})

it('rotates only completed app backups and never overwrites a collision', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rotation-'))
  try {
    const world = join(root, 'world')
    const backups = join(root, 'backups')
    await mkdir(world)
    await writeFile(join(world, 'level.dat'), 'level')
    const first = new Date('2026-01-01T00:00:00Z')
    const last = new Date('2026-01-02T00:00:00Z')
    await backupWorld(world, backups, first, 1)
    const original = join(backups, '2026-01-01T00-00-00', 'world')
    await expect(backupWorld(original, backups, last, 1)).rejects.toThrow('pastas separadas')
    expect(await readdir(original)).toEqual(['level.dat'])
    const personal = '2025-01-01T00-00-00'
    await mkdir(join(backups, personal))
    await writeFile(join(backups, personal, 'notes'), 'keep')
    const opened = '2025-02-01T00-00-00'
    const active = join(backups, opened, 'world')
    await mkdir(active, { recursive: true })
    await writeFile(join(active, 'level.dat'), 'level')
    await writeFile(join(active, 'session.lock'), 'lock')
    await writeFile(join(backups, 'manual.partial'), 'keep')
    await backupWorld(world, backups, last, 1)
    await expect(backupWorld(world, backups, last, 1)).rejects.toThrow()
    expect((await readdir(backups)).sort()).toEqual([personal, opened, '2026-01-02T00-00-00', 'manual.partial'])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('copies only what changed since the last backup, and pruning that one keeps the rest whole', async () => {
  const root = await mkdtemp(join(tmpdir(), 'backup-'))
  try {
    const world = join(root, 'world')
    const backups = join(root, 'backups')
    await mkdir(join(world, 'region'), { recursive: true })
    await mkdir(join(world, 'empty'))
    await writeFile(join(world, 'level.dat'), 'first')
    await writeFile(join(world, 'region', 'far.mca'), 'untouched')
    await backupWorld(world, backups, new Date('2026-01-01T00:00:00Z'), 2)
    await writeFile(join(world, 'level.dat'), 'later')
    await backupWorld(world, backups, new Date('2026-01-02T00:00:00Z'), 2)
    const [first, second] = ['2026-01-01T00-00-00', '2026-01-02T00-00-00'].map((name) => join(backups, name, 'world'))
    const idOf = async (path: string) => (await stat(path, { bigint: true })).ino
    expect(await idOf(join(second, 'region', 'far.mca'))).toBe(await idOf(join(first, 'region', 'far.mca')))
    expect(await idOf(join(second, 'region', 'far.mca'))).not.toBe(await idOf(join(world, 'region', 'far.mca')))
    expect([await readFile(join(first, 'level.dat'), 'utf8'), await readFile(join(second, 'level.dat'), 'utf8')]).toEqual(['first', 'later'])
    expect(await readdir(second)).toContain('empty')
    await backupWorld(world, backups, new Date('2026-01-03T00:00:00Z'), 1)
    expect(await readdir(backups)).toEqual(['2026-01-03T00-00-00'])
    expect(await readFile(join(backups, '2026-01-03T00-00-00', 'world', 'region', 'far.mca'), 'utf8')).toBe('untouched')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('keeps the number chosen for all the folders together, and touches nothing else in them', async () => {
  const root = await mkdtemp(join(tmpdir(), 'backup-'))
  const [chosen, before] = [join(root, 'chosen'), join(root, 'before')]
  const make = async (dir: string, name: string) => {
    await mkdir(join(dir, name, 'world'), { recursive: true })
    await writeFile(join(dir, name, 'world', 'level.dat'), 'x')
  }
  await make(before, '2026-01-01T00-00-00')
  await make(before, '2026-01-02T00-00-00')
  await mkdir(join(before, 'minha pasta'))
  await make(chosen, '2026-01-03T00-00-00')
  await keepNewestBackups([chosen, before, join(root, 'gone')], 2)
  expect([await readdir(chosen), await readdir(before)]).toEqual([['2026-01-03T00-00-00'], ['2026-01-02T00-00-00', 'minha pasta']])
  await keepNewestBackups([chosen, before], 1)
  expect([await readdir(chosen), await readdir(before)]).toEqual([['2026-01-03T00-00-00'], ['minha pasta']])
  await rm(root, { recursive: true })
})
