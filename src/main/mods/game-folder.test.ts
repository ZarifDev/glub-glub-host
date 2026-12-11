import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { findGameFolder } from './game-folder'

describe('findGameFolder', () => {
  it('reaches the same game folder from any of the three picks', async () => {
    const instance = await mkdtemp(join(tmpdir(), 'instance-'))
    const game = join(instance, 'minecraft')
    await mkdir(join(game, 'mods'), { recursive: true })
    for (const picked of [instance, game, join(game, 'mods')]) expect(await findGameFolder(picked)).toBe(game)
    await rm(instance, { recursive: true, force: true })
  })
})
