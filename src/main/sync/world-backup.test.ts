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
