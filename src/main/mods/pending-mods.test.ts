import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { dropPendingMod, markPendingFailure, queueMods, readPendingMods } from './pending-mods'

describe('pending mods', () => {
  it('keeps each file once until it is sent', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'pending-'))
    const list = join(folder, 'pending.json')
    await queueMods(list, [join(folder, 'skins.jar')])
    await queueMods(list, [join(folder, 'skins.jar')])
    await markPendingFailure(list, join(folder, 'skins.jar'), 'Versão errada')
    expect(await readPendingMods(list)).toEqual([{ path: join(folder, 'skins.jar'), name: 'skins', error: 'Versão errada' }])
    await dropPendingMod(list, join(folder, 'skins.jar'))
    expect(await readPendingMods(list)).toEqual([])
    await rm(folder, { recursive: true })
  })
})
