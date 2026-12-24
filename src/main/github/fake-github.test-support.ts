import type { GitHubCredentials } from './client'
import { gitBlobSha } from './git-blob-sha'

type Tree = Map<string, string>

interface FakeRepo {
  owner: string
  writers: Set<string>
  branches: Map<string, string>
  assets: { id: number; name: string; content: Buffer }[]
  hasRelease: boolean
}

export interface GitHubCall {
  user: string
  method: string
  path: string
}

/** Private repositories in memory, with the few calls the app makes. */
export class FakeGitHub {
  readonly repos = new Map<string, FakeRepo>()
  private readonly blobs = new Map<string, Buffer>()
  private readonly trees = new Map<string, Tree>()
  private readonly commits = new Map<string, string>()
  private sequence = 0
  /** Asked before each request; a message makes it fail as a dropped connection. */
  findFault: (call: GitHubCall) => string | undefined = () => undefined

  credentialsOf(login: string): GitHubCredentials {
    return { token: login, onUnauthorized: () => undefined }
  }

  addWriter(repo: string, login: string): void {
    this.repos.get(repo)!.writers.add(login)
  }

  readText(repo: string, branch: string, path: string): string | undefined {
    const commit = this.repos.get(repo)?.branches.get(branch)
    const sha = commit && this.trees.get(this.commits.get(commit)!)!.get(path)
    return sha && this.blobs.get(sha)!.toString()
  }

  readonly fetch = async (address: string | Request, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(address instanceof Request ? address.url : address)
    const headers = address instanceof Request ? address.headers : new Headers(init.headers)
    const user = (headers.get('authorization') ?? '').replace('Bearer ', '')
    const method = init.method ?? 'GET'
    init.signal?.throwIfAborted()
    const fault = this.findFault({ user, method, path: url.pathname })
    if (fault) throw new TypeError(fault)
    // Without git's own protocol, everything goes through the API.
    if (url.hostname === 'github.com') return this.json({ message: 'Not Found' }, 404)
    if (url.pathname === '/graphql') return this.json({ errors: [{ message: 'sem lote' }] })
    if (url.pathname === '/user/repos') return this.createRepo(user, JSON.parse(String(init.body)).name)
    const [, name, path] = /^\/repos\/([^/]+\/[^/]+)(.*)$/.exec(decodeURIComponent(url.pathname))!
    const repo = this.repos.get(name)
    if (!repo || (repo.owner !== user && !repo.writers.has(user))) return this.json({ message: 'Not Found' }, 404)
    if (url.hostname === 'uploads.github.com') return this.addAsset(name, repo, url.searchParams.get('name')!, Buffer.from(init.body as Uint8Array))
    const body = init.body ? JSON.parse(String(init.body)) : undefined
    if (path === '') return this.json(this.describe(name, repo, user))
    if (path.startsWith('/contents/')) return this.answerContents(repo, method, path.slice('/contents/'.length), body, url)
    if (path.startsWith('/releases')) return this.answerReleases(name, repo, method, path)
    return this.answerGit(repo, method, path, body)
  }

  private json(body: unknown, status = 200): Response {
    return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { date: new Date().toUTCString() } })
  }

  private describe(fullName: string, repo: FakeRepo, user: string) {
    return { name: fullName.split('/')[1], private: true, owner: { login: repo.owner }, permissions: { admin: repo.owner === user, push: true } }
  }

  private createRepo(owner: string, name: string): Response {
    const repo: FakeRepo = { owner, writers: new Set(), branches: new Map(), assets: [], hasRelease: false }
    this.repos.set(`${owner}/${name}`, repo)
    return this.json(this.describe(`${owner}/${name}`, repo, owner))
  }

  private storeBlob(content: Buffer): string {
    const sha = gitBlobSha(content)
    this.blobs.set(sha, content)
    return sha
  }

  private commit(tree: Tree): string {
    const id = ++this.sequence
    this.trees.set(`tree-${id}`, tree)
    this.commits.set(`commit-${id}`, `tree-${id}`)
    return `commit-${id}`
  }

  private treeAt(commit: string | undefined): Tree {
    return new Map(commit ? this.trees.get(this.commits.get(commit)!) : [])
  }

  private answerContents(repo: FakeRepo, method: string, path: string, body: { branch: string; sha?: string; content: string } | undefined, url: URL): Response {
    const branch = body?.branch ?? url.searchParams.get('ref')!
    const tree = this.treeAt(repo.branches.get(branch))
    const current = tree.get(path)
    if (method === 'GET') return current ? this.json({ sha: current, content: this.blobs.get(current)!.toString('base64') }) : this.json({ message: 'Not Found' }, 404)
    if (current !== body!.sha) return this.json({ message: 'conflict' }, 409)
    if (method === 'DELETE') tree.delete(path)
    else tree.set(path, this.storeBlob(Buffer.from(body!.content, 'base64')))
    const commit = this.commit(tree)
    repo.branches.set(branch, commit)
    return this.json({ content: { sha: tree.get(path) }, commit: { sha: commit } })
  }

  private addAsset(repoName: string, repo: FakeRepo, name: string, content: Buffer): Response {
    const id = ++this.sequence
    repo.assets.push({ id, name, content })
    return this.json({ url: this.assetUrl(repoName, id) })
  }

  assetNames = (repoName: string): string[] => this.repos.get(repoName)!.assets.map(({ name }) => name)

  private assetUrl = (repoName: string, id: number): string => `https://api.github.com/repos/${repoName}/releases/assets/${id}`

  private answerReleases(repoName: string, repo: FakeRepo, method: string, path: string): Response {
    const assetId = /^\/releases\/assets\/(\d+)$/.exec(path)?.[1]
    if (assetId) return new Response(new Uint8Array(repo.assets.find(({ id }) => id === Number(assetId))!.content))
    if (method === 'POST') repo.hasRelease = true
    if (method === 'DELETE') {
      repo.hasRelease = false
      repo.assets = []
      return this.json({}, 204)
    }
    if (!repo.hasRelease) return this.json({ message: 'Not Found' }, 404)
    return this.json({ id: 1, assets: repo.assets.map(({ id, name }) => ({ id, name, state: 'uploaded', url: this.assetUrl(repoName, id) })) })
  }

  private answerGit(repo: FakeRepo, method: string, path: string, body: any): Response {
    const id = path.split('/').pop()!
    if (path.startsWith('/git/ref/heads/')) return repo.branches.has(id) ? this.json({ object: { sha: repo.branches.get(id) } }) : this.json({ message: 'Not Found' }, 404)
    if (path.startsWith('/git/matching-refs/heads/')) return this.json([...repo.branches.keys()].filter((name) => name.startsWith(id)).map((name) => ({ ref: `refs/heads/${name}` })))
    if (path.startsWith('/git/refs')) {
      if (method === 'DELETE') repo.branches.delete(id)
      else repo.branches.set(method === 'POST' ? body.ref.slice('refs/heads/'.length) : id, body.sha)
      return this.json({}, method === 'DELETE' ? 204 : 200)
    }
    if (path === '/git/blobs') return this.json({ sha: this.storeBlob(Buffer.from(body.content, 'base64')) })
    if (path.startsWith('/git/blobs/')) return new Response(new Uint8Array(this.blobs.get(id)!))
    if (path === '/git/trees') {
      const tree: Tree = new Map(this.trees.get(body.base_tree) ?? [])
      for (const change of body.tree) change.sha ? tree.set(change.path, change.sha) : tree.delete(change.path)
      this.trees.set(`tree-${++this.sequence}`, tree)
      return this.json({ sha: `tree-${this.sequence}` })
    }
    if (path.startsWith('/git/trees/')) {
      const sha = this.commits.get(id)
      if (!sha) return this.json({ message: 'Not Found' }, 404)
      const tree = [...this.trees.get(sha)!].map(([file, blob]) => ({ path: file, type: 'blob', sha: blob, size: this.blobs.get(blob)!.length }))
      return this.json({ sha, truncated: false, tree })
    }
    if (method === 'POST') {
      this.commits.set(`commit-${++this.sequence}`, body.tree)
      return this.json({ sha: `commit-${this.sequence}` })
    }
    return this.json({ author: { name: 'ana', date: '2026-01-01T00:00:00Z' } })
  }
}
