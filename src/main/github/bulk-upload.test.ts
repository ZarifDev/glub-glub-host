import { describe, expect, it, vi } from 'vitest'
import type { GitHubClient } from './client'
import { gitBlobSha } from './git-blob-sha'
import type { BulkFile } from '../group-storage/group-storage'
import { splitIntoBatches, uploadInBatches } from './bulk-upload'

const bulkFile = (path: string, text: string, size = text.length): BulkFile => {
  const content = Buffer.from(text)
  return { path, size, sha: gitBlobSha(content), read: async () => content }
}

function fakeClient(storedSha: (file: BulkFile) => string) {
  let batch: BulkFile[] = []
  const requestJson = vi.fn(async (method: string, path: string): Promise<unknown> => {
    if (method === 'GET' && path.includes('matching-refs')) return []
    if (method === 'GET') return { sha: 'tree', truncated: false, tree: batch.map((file) => ({ path: file.path, type: 'blob', sha: storedSha(file), size: file.size })) }
    return undefined
  })
  const requestGraphql = vi.fn(async (_query: string, variables: unknown) => {
    const input = (variables as { input: { fileChanges: { additions: { path: string; contents: string }[] } } }).input
    batch = input.fileChanges.additions.map(({ path, contents }) => bulkFile(path, Buffer.from(contents, 'base64').toString()))
    return { createCommitOnBranch: { commit: { oid: 'commit' } } }
  })
  return { requestJson, requestGraphql, repositoryName: 'ana/mundo' } as unknown as GitHubClient & { requestJson: typeof requestJson; requestGraphql: typeof requestGraphql }
}

const run = (client: GitHubClient, files: BulkFile[], onBatchStored = vi.fn()) =>
  uploadInBatches({ client, files, anchorCommit: 'anchor', signal: new AbortController().signal, beforeRequest: async () => undefined, onRateLimitWait: () => undefined, onBatchStored })

describe('splitIntoBatches', () => {
  it('starts a new batch when the files pass the size or count limit', () => {
    const small = Array.from({ length: 101 }, (_, index) => bulkFile(`f${index}`, 'x'))
    expect(splitIntoBatches(small).map((batch) => batch.length)).toEqual([100, 1])
    const heavy = [bulkFile('a', 'a', 6 * 1024 * 1024), bulkFile('b', 'b', 6 * 1024 * 1024)]
    expect(splitIntoBatches(heavy).map((batch) => batch.length)).toEqual([1, 1])
  })
})

describe('uploadInBatches', () => {
  it('stores each batch with one request and deletes the temporary branch', async () => {
    const files = [bulkFile('world/a.dat', 'a'), bulkFile('world/b.dat', 'b')]
    const client = fakeClient((file) => file.sha)
    const onBatchStored = vi.fn()
    await run(client, files, onBatchStored)
    expect(client.requestGraphql).toHaveBeenCalledTimes(1)
    expect(onBatchStored).toHaveBeenCalledTimes(1)
    expect(client.requestJson.mock.calls.map(([method]) => method)).toEqual(['GET', 'POST', 'GET', 'DELETE'])
  })

  it('deletes the branches an earlier app left behind', async () => {
    const client = fakeClient((file) => file.sha)
    client.requestJson.mockImplementationOnce(async () => [{ ref: 'refs/heads/upload-old' }])
    await run(client, [bulkFile('world/a.dat', 'a')])
    const deleted = client.requestJson.mock.calls.filter(([method]) => method === 'DELETE').map(([, path]) => path)
    expect(deleted).toContain('/git/refs/heads/upload-old')
  })

  it('fails and still deletes the branch when GitHub stored something else', async () => {
    const client = fakeClient(() => 'f'.repeat(40))
    const onBatchStored = vi.fn()
    await expect(run(client, [bulkFile('world/a.dat', 'a')], onBatchStored)).rejects.toThrow()
    expect(onBatchStored).not.toHaveBeenCalled()
    expect(client.requestJson.mock.calls.at(-1)?.[0]).toBe('DELETE')
  })
})
