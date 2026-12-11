import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModFile } from '../../shared/contract'
import { syncPathsFor } from '../sync/sync-paths'
import { pickServerModsCached } from './server-mods-cache'

const file = (name: string, sha1: string): ModFile => ({ name, sha1, size: 1, url: 'https://example.test', isClientOnly: false })
const readNothing = vi.fn(async () => '')

describe('pickServerModsCached', () => {
  let serverDir: string

  beforeEach(async () => {
    serverDir = await mkdtemp(join(tmpdir(), 'picked-mods-'))
    readNothing.mockClear()
  })

  afterEach(() => rm(serverDir, { recursive: true, force: true }))

  it('reads the jars once while the list and the rejected mods stay the same', async () => {
    const files = [file('a.jar', 'a'.repeat(40))]
    const first = await pickServerModsCached(serverDir, files, readNothing, [])
    const readsAfterFirst = readNothing.mock.calls.length
    expect(await pickServerModsCached(serverDir, files, readNothing, [])).toEqual(first)
    expect(readNothing.mock.calls.length).toBe(readsAfterFirst)
  })

  it('picks again when the saved answer is damaged', async () => {
    const files = [file('a.jar', 'a'.repeat(40))]
    const { pickedServerMods } = syncPathsFor(serverDir)
    await mkdir(join(pickedServerMods, '..'), { recursive: true })
    await writeFile(pickedServerMods, '{ not json')
    expect(await pickServerModsCached(serverDir, files, readNothing, [])).toEqual(['a.jar'])
  })

  it('picks again when a mod was rejected', async () => {
    const files = [file('a.jar', 'a'.repeat(40))]
    await pickServerModsCached(serverDir, files, readNothing, [])
    expect(await pickServerModsCached(serverDir, files, readNothing, ['a.jar'])).toEqual([])
  })
})
