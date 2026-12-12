import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readModsSignature } from './mods-signature'

describe('readModsSignature', () => {
  let game: string

  beforeEach(async () => {
    game = await mkdtemp(join(tmpdir(), 'signature-'))
    await mkdir(join(game, 'mods'))
    await mkdir(join(game, 'config'))
    await writeFile(join(game, 'mods', 'a.jar'), 'a')
    await writeFile(join(game, 'config', 'a.toml'), 'a')
  })
  afterEach(() => rm(game, { recursive: true, force: true }))

  it('stays the same while nothing changes', async () => {
    expect(await readModsSignature(game)).toBe(await readModsSignature(game))
  })

  it('changes when a mod is added or a setting is edited', async () => {
    const before = await readModsSignature(game)
    await writeFile(join(game, 'mods', 'b.jar'), 'b')
    const withMod = await readModsSignature(game)
    expect(withMod).not.toBe(before)
    await utimes(join(game, 'config', 'a.toml'), new Date(), new Date(Date.now() + 60_000))
    expect(await readModsSignature(game)).not.toBe(withMod)
  })

  it('ignores folders the pack does not own', async () => {
    const before = await readModsSignature(game)
    await mkdir(join(game, 'saves'))
    await writeFile(join(game, 'saves', 'level.dat'), 'x')
    expect(await readModsSignature(game)).toBe(before)
  })
})
