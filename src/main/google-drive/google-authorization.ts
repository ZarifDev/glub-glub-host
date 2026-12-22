import { createHash, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { GoogleConnectionError } from './google-client'

const AUTHORIZATION_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
// Files made by the other members are out of reach of the narrower drive.file scope.
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive'
const LOOPBACK_ADDRESS = '127.0.0.1'
const LOGIN_TIMEOUT_MS = 10 * 60_000
const TOKEN_TIMEOUT_MS = 20_000
const VERIFIER_BYTES = 32
const MS_PER_SECOND = 1_000
const DENIED_MESSAGE = 'Login cancelado'
const FAILED_MESSAGE = 'Login do Google falhou'
const SCOPE_MISSING_MESSAGE = 'Marque o acesso ao Google Drive'
const RETURN_PAGE = '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Glub Glub Host</title><p>Pronto. Volte para o Glub Glub Host.</p></html>'

export interface GoogleApp {
  clientId: string
  /** Google asks desktop apps for one although it is no secret there; it comes from the build, never from the repository. */
  clientSecret?: string
}

export interface GoogleTokens {
  accessToken: string
  expiresAt: number
  /** Only on the first exchange. */
  refreshToken?: string
}

/** The sign-in was taken back or expired: only signing in again helps. */
export class SignInExpiredError extends Error {
  constructor() {
    super('Faça login de novo')
  }
}

interface TokenResponse {
  access_token?: string
  refresh_token?: string
  expires_in?: number
  scope?: string
  error?: string
}

const randomText = (): string => randomBytes(VERIFIER_BYTES).toString('base64url')

async function requestTokens(app: GoogleApp, fields: Record<string, string>, signal?: AbortSignal): Promise<GoogleTokens> {
  const timeout = AbortSignal.timeout(TOKEN_TIMEOUT_MS)
  let response: Response
  let answer: TokenResponse
  try {
    response = await fetch(TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({ client_id: app.clientId, ...(app.clientSecret && { client_secret: app.clientSecret }), ...fields }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    })
    answer = (await response.json()) as TokenResponse
  } catch (error) {
    if (signal?.aborted) throw new Error(DENIED_MESSAGE, { cause: error })
    throw new GoogleConnectionError(error)
  }
  if (answer.error === 'invalid_grant') throw new SignInExpiredError()
  if (!response.ok || !answer.access_token || !answer.expires_in) throw new Error(`${FAILED_MESSAGE} (${answer.error ?? response.status})`)
  // The person can untick the access on Google's page and still finish the sign-in.
  if (answer.scope !== undefined && !answer.scope.split(' ').includes(DRIVE_SCOPE)) throw new Error(SCOPE_MISSING_MESSAGE)
  return { accessToken: answer.access_token, expiresAt: Date.now() + answer.expires_in * MS_PER_SECOND, refreshToken: answer.refresh_token }
}

export const refreshTokens = (app: GoogleApp, refreshToken: string): Promise<GoogleTokens> =>
  requestTokens(app, { grant_type: 'refresh_token', refresh_token: refreshToken })

/** The first visit carrying the state sent; anything else that reaches the port is not Google's answer. */
function waitForCode(server: Server, state: string, signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error(DENIED_MESSAGE)), { once: true })
    server.on('request', (request, response) => {
      const { searchParams } = new URL(request.url ?? '/', `http://${LOOPBACK_ADDRESS}`)
      if (searchParams.get('state') !== state) {
        response.writeHead(404).end()
        return
      }
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' }).end(RETURN_PAGE)
      const code = searchParams.get('code')
      if (code) resolve(code)
      else reject(new Error(DENIED_MESSAGE))
    })
  })
}

/** Signs in on the system browser, which answers to a port open only on this PC and only while it waits. */
export async function authorizeWithGoogle(app: GoogleApp, openBrowser: (url: string) => Promise<void>, signal: AbortSignal): Promise<GoogleTokens> {
  const limit = AbortSignal.any([signal, AbortSignal.timeout(LOGIN_TIMEOUT_MS)])
  const verifier = randomText()
  const state = randomText()
  const server = createServer()
  server.listen(0, LOOPBACK_ADDRESS)
  try {
    await once(server, 'listening', { signal: limit })
    const redirectUri = `http://${LOOPBACK_ADDRESS}:${(server.address() as AddressInfo).port}`
    const code = waitForCode(server, state, limit)
    // Answered before the browser even opens when the login is cancelled at once.
    code.catch(() => undefined)
    await openBrowser(`${AUTHORIZATION_URL}?${new URLSearchParams({
      client_id: app.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: DRIVE_SCOPE,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      state,
      prompt: 'consent select_account'
    })}`)
    return await requestTokens(app, { grant_type: 'authorization_code', code: await code, code_verifier: verifier, redirect_uri: redirectUri }, limit)
  } finally {
    server.close()
    server.closeAllConnections()
  }
}
