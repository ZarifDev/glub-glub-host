import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import type * as FileSystem from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bringWorldHome, bringWorldTo } from './lan-world-place'

// Stands for a game on another drive: a folder cannot be renamed into another parent.
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof FileSystem>()
  return {
    ...real,
    rename: async (from: string, to: string) => {
      if (dirname(from) !== dirname(to) && !to.endsWith('.json')) throw Object.assign(new Error('EXDEV'), { code: 'EXDEV' })
      await real.rename(from, to)
    }
  }
})

let root: string
afterEach(() => rm(root, { recursive: true, force: true }))

describe('lending the world across drives', () => {
  it('copies it whole both ways and leaves no rest behind', async () => {
    root = await mkdtemp(join(tmpdir(), 'glub-drive-'))
    const world = join(root, 'home', 'saves', 'Amigos')
    const game = join(root, 'other')
    await mkdir(world, { recursive: true })
    await writeFile(join(world, 'level.dat'), 'mundo')
    await bringWorldTo(world, game)
    expect(await readdir(join(game, 'saves'))).toEqual(['Amigos'])
    await writeFile(join(game, 'saves', 'Amigos', 'level.dat'), 'played')
    await bringWorldHome(world)
    expect(await readFile(join(world, 'level.dat'), 'utf8')).toBe('played')
    expect(await readdir(join(root, 'home', 'saves'))).toEqual(['Amigos'])
    expect(await readdir(join(game, 'saves'))).toEqual([])
  })
})
