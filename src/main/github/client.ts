import { ReadableStream } from 'node:stream/web'
import { setTimeout as delay } from 'node:timers/promises'
import type { WorldRepo } from '../../shared/contract'
import { HttpStatus, isServerError } from './http-status'

const API_ROOT = 'https://api.github.com'
const GIT_ROOT = 'https://github.com'
const GIT_USER = 'x-access-token'
const API_VERSION = '2022-11-28'
const JSON_MEDIA_TYPE = 'application/vnd.github+json'
const RAW_MEDIA_TYPE = 'application/vnd.github.raw+json'
const GRAPHQL_PATH = '/graphql'
const REPOS_PREFIX = '/repos/'
const GRAPHQL_EMPTY_MESSAGE = 'Resposta vazia do GitHub'
const MAX_ATTEMPTS = 4
const FIRST_RETRY_DELAY_MS = 2_000
const RATE_LIMIT_FALLBACK_DELAY_MS = 60_000
const MS_PER_SECOND = 1_000
const NO_CONNECTION_MESSAGE = 'Sem conexão com o GitHub'
const LOGIN_EXPIRED_MESSAGE = 'Faça login de novo'

export interface GitHubCredentials {
  token: string
  onUnauthorized(): void
}

export interface RequestOptions {
  body?: unknown
  signal?: AbortSignal
  /** Defaults to GET only: a repeated write after a lost response could apply twice. */
  isRetryable?: boolean
  onRateLimitWait?(waitMs: number): void
  /** For GETs polled again and again: a 304 answer does not count against the rate limit. */
  isConditional?: boolean
  /** How long each attempt may take; without it a connection that never answers holds the caller for minutes. */
  timeoutMs?: number
}

interface ConditionalEntry {
  etag: string
  text: string
}

class GitHubError extends Error {
  constructor(
    readonly status: number,
    readonly apiMessage: string
  ) {
    super(status === HttpStatus.unauthorized ? LOGIN_EXPIRED_MESSAGE : `Falha no GitHub (${status})`)
  }
}

class GitHubConnectionError extends Error {}

export const hasStatus = (error: unknown, ...statuses: number[]): boolean =>
  error instanceof GitHubError && statuses.includes(error.status)

/** The request may or may not have been applied: no response, or a server error. */
export const isAmbiguousFailure = (error: unknown): boolean =>
  error instanceof GitHubConnectionError || (error instanceof GitHubError && isServerError(error.status))

const limited = (signal: AbortSignal | undefined, timeoutMs: number): AbortSignal =>
  AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(timeoutMs)])

const backoffDelay = (attempt: number): number => FIRST_RETRY_DELAY_MS * 2 ** (attempt - 1)

function rateLimitDelay(response: Response): number | undefined {
  const retryAfterSeconds = Number(response.headers.get('retry-after'))
  const isExhausted = response.headers.get('x-ratelimit-remaining') === '0'
  const isRateLimited =
    response.status === HttpStatus.tooManyRequests ||
    (response.status === HttpStatus.forbidden && (retryAfterSeconds > 0 || isExhausted))
  if (!isRateLimited) return undefined
  if (retryAfterSeconds > 0) return retryAfterSeconds * MS_PER_SECOND
  const resetSeconds = Number(response.headers.get('x-ratelimit-reset'))
  if (isExhausted && resetSeconds > 0) return Math.max(resetSeconds * MS_PER_SECOND - Date.now(), 0)
  return RATE_LIMIT_FALLBACK_DELAY_MS
}

async function readApiMessage(response: Response): Promise<string> {
  const body = await response.text()
  try {
    return (JSON.parse(body) as { message?: string }).message ?? response.statusText
  } catch {
    return body || response.statusText
  }
}

/** Paths are relative to the base path: the API root for account calls, `/repos/{owner}/{name}` for repository calls. */
export class GitHubClient {
  private clockOffsetMs = 0
  private readonly conditional = new Map<string, ConditionalEntry>()

  constructor(
    private readonly credentials: GitHubCredentials,
    private readonly basePath = ''
  ) {}

  static forRepo({ owner, name }: WorldRepo, credentials: GitHubCredentials): GitHubClient {
    return new GitHubClient(credentials, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`)
  }

  /** GitHub's clock as of the last response, so lock ages never depend on a skewed local clock. */
  serverNow(): Date {
    return new Date(Date.now() + this.clockOffsetMs)
  }

  /** Resolves to undefined for empty bodies such as 204 No Content. */
  async requestJson<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
    const cached = options.isConditional ? this.conditional.get(path) : undefined
    const response = await this.send(method, path, JSON_MEDIA_TYPE, options, cached?.etag)
    const text = response.status === HttpStatus.notModified && cached ? cached.text : await response.text()
    const etag = response.headers.get('etag')
    if (options.isConditional && etag) this.conditional.set(path, { etag, text })
    return (text ? JSON.parse(text) : undefined) as T
  }

  /** The path of a repository client, as GraphQL names it. */
  get repositoryName(): string {
    return decodeURIComponent(this.basePath.slice(REPOS_PREFIX.length))
  }

  /** GraphQL answers 200 even when it fails, so the errors are read from the body. */
  async requestGraphql<T>(query: string, variables: unknown, options: RequestOptions = {}): Promise<T> {
    const root = new GitHubClient(this.credentials)
    const result = await root.requestJson<{ data?: T; errors?: { message: string }[] }>('POST', GRAPHQL_PATH, { ...options, body: { query, variables } })
    if (result.errors?.length || !result.data) throw new Error(result.errors?.[0]?.message ?? GRAPHQL_EMPTY_MESSAGE)
    return result.data
  }

  async requestBytes(path: string, options: RequestOptions = {}): Promise<Buffer> {
    return this.readBytes(path, RAW_MEDIA_TYPE, options)
  }

  /** A repository archive: GitHub answers with a redirect to the download address. */
  requestArchive(path: string, options: RequestOptions = {}): Promise<Buffer> {
    return this.readBytes(path, JSON_MEDIA_TYPE, options)
  }

  /** Git's own protocol, for this repository. Not repeated here: the body is written as it goes. */
  async requestGit(service: 'git-receive-pack', body: AsyncIterable<Buffer>, signal: AbortSignal): Promise<Buffer> {
    const init: RequestInit & { duplex: 'half' } = {
      method: 'POST',
      signal,
      headers: {
        Authorization: `Basic ${Buffer.from(`${GIT_USER}:${this.credentials.token}`).toString('base64')}`,
        'Content-Type': `application/x-${service}-request`,
        Accept: `application/x-${service}-result`
      },
      body: ReadableStream.from(body) as RequestInit['body'],
      duplex: 'half'
    }
    let response: Response
    let answer: Buffer
    try {
      response = await fetch(`${GIT_ROOT}/${this.repositoryName}.git/${service}`, init)
      answer = Buffer.from(await response.arrayBuffer())
    } catch (error) {
      signal.throwIfAborted()
      throw new GitHubConnectionError(NO_CONNECTION_MESSAGE, { cause: error })
    }
    if (response.ok) return answer
    if (response.status === HttpStatus.unauthorized) this.credentials.onUnauthorized()
    throw new GitHubError(response.status, answer.toString('utf8'))
  }

  private async readBytes(path: string, mediaType: string, options: RequestOptions): Promise<Buffer> {
    const response = await this.send('GET', path, mediaType, options)
    return Buffer.from(await response.arrayBuffer())
  }

  private async send(method: string, path: string, accept: string, options: RequestOptions, etag?: string): Promise<Response> {
    const { body, signal, timeoutMs } = options
    const isRetryable = options.isRetryable ?? method === 'GET'
    const init: RequestInit = {
      method,
      signal,
      headers: {
        Accept: accept,
        Authorization: `Bearer ${this.credentials.token}`,
        'X-GitHub-Api-Version': API_VERSION,
        ...(etag === undefined ? {} : { 'If-None-Match': etag }),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    }
    for (let attempt = 1; ; attempt++) {
      const canRetry = isRetryable && attempt < MAX_ATTEMPTS
      let response: Response
      try {
        response = await fetch(API_ROOT + this.basePath + path, timeoutMs ? { ...init, signal: limited(signal, timeoutMs) } : init)
      } catch (error) {
        if (signal?.aborted) throw error
        if (!canRetry) throw new GitHubConnectionError(NO_CONNECTION_MESSAGE, { cause: error })
        await delay(backoffDelay(attempt), undefined, { signal })
        continue
      }
      this.syncClock(response)
      if (response.ok || response.status === HttpStatus.notModified) return response
      if (response.status === HttpStatus.unauthorized) this.credentials.onUnauthorized()
      // A rate-limited request was never applied, so waiting it out is safe for any method.
      const rateLimitWait = rateLimitDelay(response)
      if (rateLimitWait !== undefined) {
        await response.body?.cancel()
        options.onRateLimitWait?.(rateLimitWait)
        await delay(rateLimitWait, undefined, { signal })
        attempt--
        continue
      }
      if (!canRetry || !isServerError(response.status)) {
        throw new GitHubError(response.status, await readApiMessage(response))
      }
      await response.body?.cancel()
      await delay(backoffDelay(attempt), undefined, { signal })
    }
  }

  private syncClock(response: Response): void {
    const serverTime = Date.parse(response.headers.get('date') ?? '')
    if (!Number.isNaN(serverTime)) this.clockOffsetMs = serverTime - Date.now()
  }
}
