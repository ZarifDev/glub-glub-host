import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { backupWorld } from './world-backup'

describe('a backup cut short', () => {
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
