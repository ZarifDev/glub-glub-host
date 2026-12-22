import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { zipFolders } from '../mods/pack-archive'
import type { GitHubClient } from './client'
import { gitBlobSha } from './git-blob-sha'
import type { SnapshotFiles } from '../group-storage/group-storage'
import { downloadSnapshot } from './snapshot-download'

describe('downloadSnapshot', () => {
  let workDir: string
  let snapshot: SnapshotFiles

  beforeEach(async () => {
    workDir = await mkdtemp(join(tmpdir(), 'snapshot-test-'))
    await mkdir(join(workDir, 'ana-mundo-abc123', 'world'), { recursive: true })
    await writeFile(join(workDir, 'ana-mundo-abc123', 'world', 'level.dat'), 'level')
    const archive = join(workDir, 'repo.tar.gz')
    await zipFolders(workDir, ['ana-mundo-abc123'], archive)
    const client = { requestArchive: async () => readFile(archive) } as unknown as GitHubClient
    snapshot = await downloadSnapshot(client, 'abc123', new AbortController().signal)
  })

  afterEach(async () => {
    await snapshot.dispose()
    await rm(workDir, { recursive: true, force: true })
  })

  it('answers with a file only when its content is the blob asked for', async () => {
    expect((await snapshot.read('world/level.dat', gitBlobSha(Buffer.from('level'))))?.toString()).toBe('level')
    expect(await snapshot.read('world/level.dat', gitBlobSha(Buffer.from('other')))).toBeUndefined()
    expect(await snapshot.read('world/missing.dat', gitBlobSha(Buffer.from('level')))).toBeUndefined()
  })
})
