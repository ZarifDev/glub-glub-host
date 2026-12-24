import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import type { DriveCredentials } from './drive-credentials'
import { FOLDER_MEDIA_TYPE } from './drive-files'

const CLOCK_SKEW_MS = 3 * 60 * 60_000

interface FakeFile {
  id: string
  name: string
  owner: string
  parents: string[]
  properties: Record<string, string>
  createdTime: string
  trashed: boolean
  mimeType?: string
  content: Buffer
  writers: Map<string, string>
}

interface FakeDocument {
  /** Every state it ever had, so a read can answer with an old one. */
  states: { revision: number; text: string }[]
}

export type GoogleFault = 'offline' | 'lost-answer' | 'late-write' | 'server-error' | 'rate-limit'

interface Call {
  user: string
  method: string
  url: URL
  init: RequestInit
}

/**
 * Drive and Docs in memory, for several accounts at once. A document write is refused when its revision is old, as
 * the Docs API promises; everything else may be late, stale or lost.
 */
export class FakeGoogle {
  readonly files = new Map<string, FakeFile>()
  private readonly documents = new Map<string, FakeDocument>()
  private readonly sessions = new Map<string, object>()
  readonly calls: Call[] = []
  private sequence = 0
  /** Far from the clocks of the PCs, which must not matter. */
  get now(): number {
    return Date.now() + CLOCK_SKEW_MS
  }

  /** Asked before each request. */
  nextFault: (call: Call) => GoogleFault | undefined = () => undefined
  /** How many states back a document read may answer. */
  staleReads: () => number = () => 0
  latencyMs: () => number = () => 0

  credentialsOf(login: string): DriveCredentials {
    return { kind: 'google-drive', login, sessionId: login, readAccessToken: async () => login, onUnauthorized: () => undefined }
  }

  readonly fetch = async (address: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const headers = address instanceof Request ? address.headers : new Headers(init.headers)
    const user = String(headers.get('authorization')).replace('Bearer ', '')
    const call: Call = { user, method: init.method ?? 'GET', url: new URL(address instanceof Request ? address.url : address), init }
    this.calls.push(call)
    await this.wait()
    init.signal?.throwIfAborted()
    const fault = this.nextFault(call)
    if (fault === 'offline') throw new TypeError('offline')
    if (fault === 'server-error') return this.json({ error: { status: 'INTERNAL' } }, 503)
    if (fault === 'rate-limit') return this.json({ error: { errors: [{ reason: 'userRateLimitExceeded' }] } }, 403)
    if (fault === 'late-write') {
      // The sender gives up, and only later does the write reach the service.
      void delay(5).then(() => this.answer(call))
      throw new TypeError('timeout')
    }
    const response = this.answer(call)
    await this.wait()
    if (fault === 'lost-answer') throw new TypeError('answer lost')
    return response
  }

  /** What the document holds now, whatever a stale read says. */
  textOf(branch: string): string {
    const folder = [...this.files.values()].find(({ mimeType }) => mimeType === FOLDER_MEDIA_TYPE)!
    return this.documents.get(folder.properties[branch])!.states.at(-1)!.text
  }

  setText(branch: string, text: string): void {
    const folder = [...this.files.values()].find(({ mimeType }) => mimeType === FOLDER_MEDIA_TYPE)!
    const { states } = this.documents.get(folder.properties[branch])!
    states.push({ revision: states.at(-1)!.revision + 1, text })
  }

  countUploads(): number {
    return this.calls.filter(({ method, url }) => method === 'POST' && url.pathname.startsWith('/upload/')).length
  }

  private async wait(): Promise<void> {
    const latency = this.latencyMs()
    if (latency > 0) await delay(latency)
  }

  private json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { date: new Date(this.now).toUTCString() } })
  }

  private canSee(user: string, file: FakeFile): boolean {
    const isShared = (id: string): boolean => {
      const target = this.files.get(id)
      return Boolean(target && (target.owner === user || target.writers.has(user) || target.parents.some(isShared)))
    }
    return isShared(file.id)
  }

  private answer({ user, method, url, init }: Call): Response {
    if (url.hostname === 'docs.googleapis.com') return this.answerDocs(user, method, url, init)
    if (url.pathname.startsWith('/upload/')) return this.answerUpload(user, method, url, init)
    const [, id, action, permissionId] = /^\/drive\/v3\/files(?:\/([^/]+))?(?:\/(permissions|copy)(?:\/(.+))?)?$/.exec(url.pathname) ?? []
    if (!id) return method === 'POST' ? this.json({ id: this.create(user, JSON.parse(String(init.body)), Buffer.alloc(0)).id }) : this.list(user, url)
    const file = this.files.get(id)
    if (!file || !this.canSee(user, file)) return this.json({ error: { errors: [{ reason: 'notFound' }] } }, 404)
    if (action === 'copy') return this.json({ id: this.create(user, JSON.parse(String(init.body)), file.content).id })
    if (action) return this.answerPermissions(file, method, permissionId, init)
    if (method === 'GET' && url.searchParams.get('alt') === 'media') return new Response(new Uint8Array(file.content), { headers: { date: new Date(this.now).toUTCString() } })
    if (method === 'PATCH') {
      const change = JSON.parse(String(init.body)) as Partial<FakeFile>
      if (change.trashed && file.owner !== user) return this.json({ error: { errors: [{ reason: 'insufficientFilePermissions' }] } }, 403)
      Object.assign(file, change, { properties: { ...file.properties, ...change.properties } })
    }
    return this.json({ ...this.describe(user, file), owners: [{ emailAddress: file.owner, me: file.owner === user }], capabilities: { canEdit: true } })
  }

  private answerPermissions(file: FakeFile, method: string, permissionId: string | undefined, init: RequestInit): Response {
    if (method === 'POST') {
      const { emailAddress } = JSON.parse(String(init.body)) as { emailAddress: string }
      file.writers.set(emailAddress, `permission-${++this.sequence}`)
      return this.json({})
    }
    if (method === 'DELETE') {
      for (const [email, id] of file.writers) if (id === permissionId) file.writers.delete(email)
      return new Response(null, { status: 204 })
    }
    const writers = [...file.writers].map(([emailAddress, id]) => ({ id, type: 'user', role: 'writer', emailAddress }))
    return this.json({ permissions: [{ id: 'owner', type: 'user', role: 'owner', emailAddress: file.owner }, ...writers] })
  }

  private answerDocs(user: string, method: string, url: URL, init: RequestInit): Response {
    const id = url.pathname.split('/')[3].replace(':batchUpdate', '')
    const file = this.files.get(id)
    if (!file || !this.canSee(user, file)) return this.json({ error: { status: 'NOT_FOUND' } }, 404)
    const { states } = this.documents.get(id)!
    if (method === 'GET') {
      const { revision, text } = states[Math.max(states.length - 1 - this.staleReads(), 0)]
      return this.json({ revisionId: `${user}-${revision}`, body: { content: [{ endIndex: 1 }, { endIndex: text.length + 2, paragraph: { elements: [{ textRun: { content: `${text}\n` } }] } }] } })
    }
    const { requests, writeControl } = JSON.parse(String(init.body)) as { requests: { insertText?: { text: string }; deleteContentRange?: { range: { endIndex: number } } }[]; writeControl: { requiredRevisionId: string } }
    const current = states.at(-1)!
    if (writeControl.requiredRevisionId !== `${user}-${current.revision}`) return this.json({ error: { status: 'FAILED_PRECONDITION' } }, 400)
    let text = current.text
    for (const { deleteContentRange, insertText } of requests) {
      if (deleteContentRange) text = text.slice(deleteContentRange.range.endIndex - 1)
      if (insertText) text = insertText.text + text
    }
    states.push({ revision: current.revision + 1, text })
    return this.json({})
  }

  private answerUpload(user: string, method: string, url: URL, init: RequestInit): Response {
    const body = Buffer.from((init.body as Uint8Array | string) ?? '')
    if (method === 'PUT') {
      const file = this.create(user, this.sessions.get(url.searchParams.get('upload_id')!)!, body)
      return this.json({ id: file.id, md5Checksum: createHash('md5').update(body).digest('hex') })
    }
    if (url.searchParams.get('uploadType') === 'resumable') {
      const session = `session-${++this.sequence}`
      this.sessions.set(session, JSON.parse(body.toString()))
      return new Response(null, { headers: { location: `${url.origin}${url.pathname}?upload_id=${session}` } })
    }
    const boundary = `--${/boundary=(.+)$/.exec((init.headers as Record<string, string>)['Content-Type'])![1]}`
    const metadataStart = body.indexOf('\r\n\r\n') + 4
    const metadataEnd = body.indexOf(`\r\n${boundary}`, metadataStart)
    const contentStart = body.indexOf('\r\n\r\n', metadataEnd) + 4
    const content = body.subarray(contentStart, body.lastIndexOf(`\r\n${boundary}--`))
    const file = this.create(user, JSON.parse(body.subarray(metadataStart, metadataEnd).toString()), content)
    return this.json({ id: file.id, md5Checksum: createHash('md5').update(content).digest('hex') })
  }

  private create(user: string, metadata: Partial<FakeFile>, content: Buffer): FakeFile {
    const file: FakeFile = { name: '', parents: [], properties: {}, ...metadata, id: `file-${++this.sequence}`, owner: user, trashed: false, createdTime: new Date(this.now).toISOString(), content: Buffer.from(content), writers: new Map() }
    this.files.set(file.id, file)
    if (file.mimeType?.endsWith('document')) this.documents.set(file.id, { states: [{ revision: 1, text: '' }] })
    return file
  }

  private describe(user: string, { id, name, createdTime, properties, trashed, owner }: FakeFile) {
    return { id, name, createdTime, properties, trashed, ownedByMe: owner === user, owners: [{ emailAddress: owner }], capabilities: { canEdit: true } }
  }

  /** Knows only the few filters the app writes. */
  private list(user: string, url: URL): Response {
    const query = url.searchParams.get('q')!
    const parent = /'([^']+)' in parents/.exec(query)?.[1]
    const name = /name = '([^']+)'/.exec(query)?.[1]
    const prefix = /name contains '([^']+)'/.exec(query)?.[1]
    const mimeType = /mimeType = '([^']+)'/.exec(query)?.[1]
    const kind = /value='([^']+)'/.exec(query)?.[1]
    const owner = /'([^']+)' in owners/.exec(query)?.[1]
    const isOwnerExcluded = query.includes(`not '${owner}' in owners`)
    const files = [...this.files.values()].filter(
      (file) =>
        !file.trashed &&
        this.canSee(user, file) &&
        (!parent || file.parents.includes(parent)) &&
        (!name || file.name === name) &&
        (!prefix || file.name.startsWith(prefix)) &&
        (!mimeType || file.mimeType === mimeType) &&
        (!kind || file.properties.kind === kind) &&
        (!owner || (file.owner === (owner === 'me' ? user : owner)) !== isOwnerExcluded)
    )
    return this.json({ files: files.map((file) => this.describe(user, file)) })
  }
}
