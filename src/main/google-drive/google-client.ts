import { setTimeout as delay } from 'node:timers/promises'
import { HttpStatus, isServerError } from '../github/http-status'
import type { DriveCredentials } from './drive-credentials'

const MAX_ATTEMPTS = 4
const MAX_RATE_LIMIT_WAITS = 7
const FIRST_RETRY_DELAY_MS = 1_000
const RATE_LIMIT_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded', 'RATE_LIMIT_EXCEEDED'])
const FULL_REASON = 'storageQuotaExceeded'
const NO_CONNECTION_MESSAGE = 'Sem conexão com o Google Drive'
const LOGIN_EXPIRED_MESSAGE = 'Faça login de novo'
const FULL_MESSAGE = 'Google Drive cheio. Esvazie a lixeira.'

export interface GoogleRequest {
  json?: unknown
  bytes?: { content: Buffer; mediaType: string }
  signal?: AbortSignal
  timeoutMs?: number
  /** Defaults to GET only: a repeated write after a lost response could apply twice. */
  isRetryable?: boolean
  onRateLimitWait?(waitMs: number): void
}

export class GoogleError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string | undefined
  ) {
    super(status === HttpStatus.unauthorized ? LOGIN_EXPIRED_MESSAGE : reason === FULL_REASON ? FULL_MESSAGE : `Falha no Google Drive (${status})`)
  }
}

export class GoogleConnectionError extends Error {
  constructor(cause: unknown) {
    super(NO_CONNECTION_MESSAGE, { cause })
  }
}

export const hasGoogleStatus = (error: unknown, status: number): boolean => error instanceof GoogleError && error.status === status

/** The request may or may not have been applied: no response, or a server error. */
export const isAmbiguousGoogleFailure = (error: unknown): boolean =>
  error instanceof GoogleConnectionError || (error instanceof GoogleError && isServerError(error.status))

async function readReason(response: Response): Promise<string | undefined> {
  try {
    const { error } = (await response.json()) as { error?: { status?: string; errors?: { reason?: string }[] } }
    return error?.errors?.[0]?.reason ?? error?.status
  } catch {
    return undefined
  }
}

const isRateLimit = (status: number, reason: string | undefined): boolean =>
  status === HttpStatus.tooManyRequests || (status === HttpStatus.forbidden && reason !== undefined && RATE_LIMIT_REASONS.has(reason))

const waitFor = (failures: number): number => FIRST_RETRY_DELAY_MS * 2 ** (failures - 1)

export class GoogleClient {
  private clockOffsetMs = 0

  constructor(private readonly credentials: DriveCredentials) {}

  serverNow(): Date {
    return new Date(Date.now() + this.clockOffsetMs)
  }

  async requestJson<T>(method: string, url: string, request: GoogleRequest = {}): Promise<T> {
    const text = await this.read(method, url, request, (response) => response.text())
    return (text ? JSON.parse(text) : undefined) as T
  }

  requestBytes(url: string, request: GoogleRequest = {}): Promise<Buffer> {
    return this.read('GET', url, request, async (response) => Buffer.from(await response.arrayBuffer()))
  }

  /** The body is read inside the retry, since a long download is mostly cut there. */
  async read<T>(method: string, url: string, request: GoogleRequest, readBody: (response: Response) => Promise<T>): Promise<T> {
    const { signal, onRateLimitWait } = request
    const isRetryable = request.isRetryable ?? method === 'GET'
    let failures = 0
    let rateLimitWaits = 0
    let isRefreshForced = false
    for (;;) {
      const token = await this.credentials.readAccessToken({ isRefreshForced })
      signal?.throwIfAborted()
      let failure: Error
      try {
        const response = await fetch(url, this.initOf(method, token, request))
        this.syncClock(response)
        if (response.ok) return await readBody(response)
        failure = new GoogleError(response.status, await readReason(response))
      } catch (error) {
        if (signal?.aborted) throw error
        failure = new GoogleConnectionError(error)
      }
      if (failure instanceof GoogleError) {
        if (failure.status === HttpStatus.unauthorized) {
          if (isRefreshForced) {
            this.credentials.onUnauthorized()
            throw failure
          }
          isRefreshForced = true
          continue
        }
        // A rate-limited request was never applied, so repeating it is safe for any method.
        if (isRateLimit(failure.status, failure.reason) && ++rateLimitWaits <= MAX_RATE_LIMIT_WAITS) {
          onRateLimitWait?.(waitFor(rateLimitWaits))
          await delay(waitFor(rateLimitWaits), undefined, { signal })
          continue
        }
      }
      if (!isRetryable || !isAmbiguousGoogleFailure(failure) || ++failures === MAX_ATTEMPTS) throw failure
      await delay(waitFor(failures), undefined, { signal })
    }
  }

  private initOf(method: string, token: string, { json, bytes, signal, timeoutMs }: GoogleRequest): RequestInit {
    const limits = [...(signal ? [signal] : []), ...(timeoutMs ? [AbortSignal.timeout(timeoutMs)] : [])]
    const mediaType = json === undefined ? bytes?.mediaType : 'application/json'
    return {
      method,
      signal: limits.length > 0 ? AbortSignal.any(limits) : undefined,
      headers: { Authorization: `Bearer ${token}`, ...(mediaType && { 'Content-Type': mediaType }) },
      body: json === undefined ? bytes && new Uint8Array(bytes.content) : JSON.stringify(json)
    }
  }

  private syncClock(response: Response): void {
    const serverTime = Date.parse(response.headers.get('date') ?? '')
    if (!Number.isNaN(serverTime)) this.clockOffsetMs = serverTime - Date.now()
  }
}
