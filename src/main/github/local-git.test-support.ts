import { execFileSync, spawn } from 'node:child_process'
import { buffer } from 'node:stream/consumers'
import { pipeline } from 'node:stream/promises'

export interface GitCall {
  host: string
  path: string
  method: string
  sentBytes: number
  receivedBytes: number
}

/** A real git repository on disk, behind the few addresses of GitHub the sync uses. */
export class LocalGit {
  readonly calls: GitCall[] = []
  /** Cuts the connection of the next push, before the server has it or only its answer. */
  nextCut?: 'request' | 'answer'

  constructor(private readonly dir: string) {
    this.git('init', '--bare', '--quiet', dir)
    // GitHub checks what it receives; without this, a pack it refuses would pass here.
    this.git('config', 'receive.fsckObjects', 'true')
  }

  git(...args: string[]): string {
    return execFileSync('git', args[0] === 'init' ? args : ['-C', this.dir, ...args], { encoding: 'utf8', maxBuffer: 2 ** 28, stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  }

  readonly fetch = async (address: string, init: RequestInit = {}): Promise<Response> => {
    init.signal?.throwIfAborted()
    const { hostname: host, pathname } = new URL(address)
    const call: GitCall = { host, path: pathname, method: init.method ?? 'GET', sentBytes: 0, receivedBytes: 0 }
    this.calls.push(call)
    if (host === 'github.com') return this.receivePack(call, init.body as unknown as AsyncIterable<Uint8Array>)
    const answer = this.answer(pathname.split('/').slice(4).join('/'), call, init.body as string | undefined)
    if (answer === undefined) return new Response('{"message":"Not Found"}', { status: 404 })
    const body = Buffer.isBuffer(answer) ? answer : Buffer.from(JSON.stringify(answer))
    call.receivedBytes = body.length
    return new Response(new Uint8Array(body))
  }

  private async receivePack(call: GitCall, body: AsyncIterable<Uint8Array>): Promise<Response> {
    const cut = this.nextCut
    this.nextCut = undefined
    if (cut === 'request') throw new TypeError('fetch failed')
    const server = spawn('git', ['receive-pack', '--stateless-rpc', this.dir], { stdio: ['pipe', 'pipe', 'inherit'] })
    const answer = buffer(server.stdout)
    await pipeline(async function* () {
      for await (const chunk of body) {
        call.sentBytes += chunk.length
        yield chunk
      }
    }, server.stdin)
    const content = await answer
    if (cut === 'answer') throw new TypeError('fetch failed')
    return new Response(new Uint8Array(content))
  }

  private revision(name: string): string | undefined {
    try {
      return this.git('rev-parse', '--verify', '--quiet', name)
    } catch {
      return undefined
    }
  }

  private answer(path: string, { method }: GitCall, body: string | undefined): unknown {
    const id = path.split('/').pop()!
    if (path.startsWith('git/ref/heads/')) {
      const sha = this.revision(`refs/heads/${id}`)
      return sha && { object: { sha } }
    }
    if (path.startsWith('git/matching-refs/')) return this.git('for-each-ref', '--format=%(refname)', `refs/heads/${id}*`).split('\n').filter(Boolean).map((ref) => ({ ref }))
    if (path.startsWith('git/refs') && method !== 'GET') {
      const { ref = `refs/heads/${id}`, sha } = body ? JSON.parse(body) : {}
      return this.git('update-ref', ...(sha ? [ref, sha] : ['-d', ref]))
    }
    if (path.startsWith('git/blobs/')) return execFileSync('git', ['-C', this.dir, 'cat-file', 'blob', id], { maxBuffer: 2 ** 28 })
    if (path.startsWith('git/trees/') && method === 'GET') {
      if (!this.revision(id)) return undefined
      const tree = this.git('ls-tree', '-r', '-l', id).split('\n').filter(Boolean).map((line) => /^\d+ (\w+) (\w+) +(\d+)\t(.*)$/.exec(line)!)
      return { sha: this.revision(`${id}^{tree}`), truncated: false, tree: tree.map(([, type, sha, size, file]) => ({ path: file, type, sha, size: Number(size) })) }
    }
    if (path.startsWith('git/commits/')) return { author: { name: this.git('log', '-1', '--format=%an', id), date: this.git('log', '-1', '--format=%aI', id) } }
    return undefined
  }
}
