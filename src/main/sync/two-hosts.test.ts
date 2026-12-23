import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GitHubStorage } from '../github/github-storage'
import { gitBlobSha } from '../github/git-blob-sha'
import { WorldSync } from './world-sync'
import { syncPathsFor } from './sync-paths'

type Tree = Map<string, string>

/** A repository in memory that answers the Git calls the sync makes. */
function fakeGitHub() {
  const blobs = new Map<string, Buffer>()
  const trees = new Map<string, Tree>()
  const commits = new Map<string, string>()
  let head: string | undefined
  let sequence = 0
  const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })

  return async (url: string, init: RequestInit): Promise<Response> => {
    // Without git's own protocol, everything goes through the API.
    if (url.startsWith('https://github.com')) return json({ message: 'Not Found' }, 404)
    const path = url.split('/repos/amigos/mundo')[1]
    const body = init.body ? JSON.parse(String(init.body)) : undefined
    const id = path.split('/').pop()!.split('?')[0]
    if (path.startsWith('/git/ref/')) return head ? json({ object: { sha: head } }) : json({ message: 'Not Found' }, 404)
    if (path.startsWith('/git/refs')) return json((head = body.sha))
    if (path === '/git/blobs') {
      const content = Buffer.from(body.content, 'base64')
      blobs.set(gitBlobSha(content), content)
      return json({ sha: gitBlobSha(content) })
    }
    if (path.startsWith('/git/blobs/')) return new Response(new Uint8Array(blobs.get(id)!))
    if (path === '/git/trees') {
      const tree: Tree = new Map(trees.get(body.base_tree) ?? [])
      for (const change of body.tree) change.sha ? tree.set(change.path, change.sha) : tree.delete(change.path)
      trees.set(`tree-${++sequence}`, tree)
      return json({ sha: `tree-${sequence}` })
    }
    if (path.startsWith('/git/trees/')) {
      const treeSha = commits.get(id)
      if (!treeSha) return json({ message: 'Not Found' }, 404)
      const tree = [...trees.get(treeSha)!].map(([file, sha]) => ({ path: file, type: 'blob', sha, size: blobs.get(sha)!.length }))
      return json({ sha: treeSha, truncated: false, tree })
    }
    if (path === '/git/commits') {
      commits.set(`commit-${++sequence}`, body.tree)
      return json({ sha: `commit-${sequence}` })
    }
    return json({ author: { name: 'ana', date: '2026-01-01T00:00:00Z' } })
  }
}

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'dois-pcs-'))
  vi.stubGlobal('fetch', fakeGitHub())
})

afterEach(async () => {
  vi.unstubAllGlobals()
  await rm(root, { recursive: true, force: true })
})

function setUpPc(name: string) {
  const worldDir = join(root, name, 'saves', 'mundo')
  const sync = new WorldSync({
    storage: new GitHubStorage({ owner: 'amigos', name: 'mundo' }, { token: 't', onUnauthorized: () => undefined }),
    serverDir: join(root, name, 'servidor'),
    playerName: name,
    listener: { onProgress: () => undefined, onRateLimitWait: () => undefined },
    resolveWorldDir: async () => worldDir,
    readBackupLimit: async () => 1
  })
  const signal = new AbortController().signal
  const write = async (file: string, text: string) => {
    await mkdir(join(worldDir, file, '..'), { recursive: true })
    await writeFile(join(worldDir, file), text)
  }
  const read = (file: string) => readFile(join(worldDir, file), 'utf8')
  const open = async () => sync.reconcile((await sync.inspect(signal)).facts, signal)
  const close = () => sync.pushFinal(signal)
  return { sync, write, read, open, close }
}

describe('two hosts', () => {
  it('discards staged files after a failed upload and retries from the local world', async () => {
    const ana = setUpPc('ana')
    const staging = syncPathsFor(join(root, 'ana', 'servidor')).staging
    const github = fakeGitHub()
    let rejected = false
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (!rejected && url.endsWith('/git/blobs')) {
        rejected = true
        return new Response('{}', { status: 422 })
      }
      return github(url, init)
    })
    await ana.write('level.dat', 'mundo')
    await expect(ana.close()).rejects.toThrow()
    expect(rejected).toBe(true)
    await expect(readdir(staging)).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await ana.read('level.dat')).toBe('mundo')
    await ana.close()
    const bia = setUpPc('bia')
    await bia.open()
    expect(await bia.read('level.dat')).toBe('mundo')
  })

  it('pass the same world back and forth, new files included', async () => {
    const ana = setUpPc('ana')
    const bia = setUpPc('bia')

    await ana.open()
    await ana.sync.markServerStarted()
    await ana.write('level.dat', 'mundo da ana')
    await ana.write('region/r.0.0.mca', 'casa')
    await ana.close()

    await bia.open()
    expect(await bia.read('level.dat')).toBe('mundo da ana')
    expect(await bia.read('region/r.0.0.mca')).toBe('casa')
    await bia.sync.markServerStarted()
    await bia.write('region/r.1.0.mca', 'mina')
    await bia.close()

    await ana.open()
    expect(await ana.read('region/r.1.0.mca')).toBe('mina')
  })
})
