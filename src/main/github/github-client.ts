const API_ROOT = 'https://api.github.com'
const API_VERSION = '2022-11-28'
const JSON_MEDIA_TYPE = 'application/vnd.github+json'
const RAW_MEDIA_TYPE = 'application/vnd.github.raw+json'
const MAX_ATTEMPTS = 4
const FIRST_RETRY_DELAY_MS = 2_000
const MAX_RETRY_DELAY_MS = 60_000
const HTTP_UNAUTHORIZED = 401
const HTTP_FORBIDDEN = 403
const HTTP_TOO_MANY_REQUESTS = 429
const HTTP_SERVER_ERROR = 500

export interface RepoRef {
  owner: string
  repo: string
}

export const isSameRepo = (repo: RepoRef, other: RepoRef): boolean =>
  repo.owner.toLowerCase() === other.owner.toLowerCase() && repo.repo.toLowerCase() === other.repo.toLowerCase()

export class GitHubError extends Error {
  constructor(
    readonly status: number,
    apiMessage: string
  ) {
    super(status === HTTP_UNAUTHORIZED ? 'Faça login de novo' : `GitHub respondeu ${status}: ${apiMessage}`)
  }
}

export const isUnauthorized = (error: unknown): boolean =>
  error instanceof GitHubError && error.status === HTTP_UNAUTHORIZED

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const backoffDelay = (attempt: number): number => FIRST_RETRY_DELAY_MS * 2 ** (attempt - 1)

function retryDelay(response: Response, attempt: number): number | undefined {
  const retryAfterSeconds = Number(response.headers.get('retry-after'))
  const isRateLimited =
    response.status === HTTP_TOO_MANY_REQUESTS ||
    (response.status === HTTP_FORBIDDEN &&
      (retryAfterSeconds > 0 || response.headers.get('x-ratelimit-remaining') === '0'))
  if (!isRateLimited && response.status < HTTP_SERVER_ERROR) return undefined
  if (retryAfterSeconds > 0) return Math.min(retryAfterSeconds * 1000, MAX_RETRY_DELAY_MS)
  const resetSeconds = Number(response.headers.get('x-ratelimit-reset'))
  if (resetSeconds > 0) return Math.min(Math.max(resetSeconds * 1000 - Date.now(), 0), MAX_RETRY_DELAY_MS)
  return backoffDelay(attempt)
}

async function readApiMessage(response: Response): Promise<string> {
  const body = await response.text()
  try {
    return (JSON.parse(body) as { message?: string }).message ?? response.statusText
  } catch {
    return body || response.statusText
  }
}

/** Paths are relative to the base path: the API root for account calls, `/repos/{owner}/{repo}` for repository calls. */
export class GitHubClient {
  constructor(
    private readonly token: string,
    private readonly basePath = ''
  ) {}

  static forRepo({ owner, repo }: RepoRef, token: string): GitHubClient {
    return new GitHubClient(token, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`)
  }

  /** Resolves to undefined for empty bodies such as 204 No Content. */
  async requestJson<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await this.send(method, path, JSON_MEDIA_TYPE, body)
    const text = await response.text()
    return (text ? JSON.parse(text) : undefined) as T
  }

  async requestBytes(path: string): Promise<Buffer> {
    const response = await this.send('GET', path, RAW_MEDIA_TYPE)
    return Buffer.from(await response.arrayBuffer())
  }

  private async send(method: string, path: string, accept: string, body?: unknown): Promise<Response> {
    const url = API_ROOT + this.basePath + path
    const init: RequestInit = {
      method,
      headers: {
        Accept: accept,
        Authorization: `Bearer ${this.token}`,
        'X-GitHub-Api-Version': API_VERSION,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    }
    for (let attempt = 1; ; attempt++) {
      const isLastAttempt = attempt === MAX_ATTEMPTS
      let response: Response
      try {
        response = await fetch(url, init)
      } catch (error) {
        if (isLastAttempt) throw new Error('Sem conexão com o GitHub', { cause: error })
        await sleep(backoffDelay(attempt))
        continue
      }
      if (response.ok) return response
      const delay = retryDelay(response, attempt)
      if (delay === undefined || isLastAttempt) throw new GitHubError(response.status, await readApiMessage(response))
      await sleep(delay)
    }
  }
}
