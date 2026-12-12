import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PHOTO_PREFIX } from '../group/player-profiles'
import { writeMemberSkins } from './member-skins'

describe('member skins', () => {
  it('writes one file per nick and never outside the folder', async () => {
    const game = await mkdtemp(join(tmpdir(), 'skins-'))
    const skin = `${PHOTO_PREFIX}AAAA`
    await writeMemberSkins(game, [{ nick: 'Ana', skin }, { nick: '../fora', skin }, { nick: 'Bia' }])
    expect(await readdir(join(game, 'cachedImages', 'skins'))).toEqual(['Ana.png'])
    await rm(game, { recursive: true })
  })
})
