import { afterEach, describe, expect, it, vi } from 'vitest'
import { GitHubClient } from '../github/client'
import { HashCache } from './hash-cache'
import { inMemoryFile } from './local-files'
import { pushFiles, WorldChangedError } from './world-sync'

const credentials = { token: 't', onUnauthorized: () => undefined }

afterEach(() => vi.unstubAllGlobals())

describe('pushFiles', () => {
  it('aborts without writing when the branch moved away from the base commit', async () => {
    const requests: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        requests.push(`${init.method} ${url}`)
        return new Response(JSON.stringify({ object: { sha: 'commit-de-outro' } }))
      })
    )
    const push = pushFiles({
      client: GitHubClient.forRepo({ owner: 'amigos', name: 'mundo' }, credentials),
      files: new Map([['world/level.dat', inMemoryFile(Buffer.from('mundo novo'))]]),
      cache: new HashCache(),
      baseCommit: 'commit-base',
      message: 'Mundo salvo',
      listener: { onProgress: () => undefined, onRateLimitWait: () => undefined },
      signal: new AbortController().signal
    })
    await expect(push).rejects.toBeInstanceOf(WorldChangedError)
    expect(requests.every((request) => request.startsWith('GET'))).toBe(true)
  })
})
