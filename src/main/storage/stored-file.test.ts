import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadSyncState } from '../sync/sync-state'
import { readJsonIfExists } from './stored-file'

describe('a file emptied by a power cut', () => {
  it('counts as absent, yet never as a world already sent', async () => {
    const root = await mkdtemp(join(tmpdir(), 'zeros-'))
    const path = join(root, 'launcher_profiles.json')
    await writeFile(path, Buffer.alloc(64))

    expect(await readJsonIfExists(path)).toBeUndefined()
    expect(await loadSyncState(path)).toEqual({ hasUnsentChanges: true })
    await writeFile(path, '{ cut')
    await expect(readJsonIfExists(path)).rejects.toThrow('launcher_profiles.json')
    await rm(root, { recursive: true, force: true })
  })
})
