import { setTimeout as delay } from 'node:timers/promises'
import type { DeviceLogin, StorageAccount } from '../../shared/contract'
import { GitHubClient, type GitHubCredentials } from './client'
import { GITHUB_OAUTH_CLIENT_ID } from './oauth-app'

const DEVICE_CODE_URL = 'https://github.com/login/device/code'
const ACCESS_TOKEN_URL = 'https://github.com/login/oauth/access_token'
const DEVICE_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code'
// Deleting a server takes a permission of its own. Asked for with the rest, so nobody signs in twice.
const REQUESTED_SCOPE = 'repo delete_repo'
const SLOW_DOWN_PENALTY_SECONDS = 5
const MS_PER_SECOND = 1_000
const EXPIRED_CODE_MESSAGE = 'Código expirou'
const DENIED_MESSAGE = 'Login cancelado'
const FAILED_MESSAGE = 'Login do GitHub falhou'
const NOT_CONFIGURED_MESSAGE = 'Login do GitHub não configurado'

export interface PendingDeviceLogin {
  login: DeviceLogin
  deviceCode: string
  intervalSeconds: number
}

interface OAuthErrorResponse {
  error?: string
}

interface DeviceCodeResponse extends OAuthErrorResponse {
  device_code: string
  user_code: string
  verification_uri: string
  expires_in: number
  interval: number
}

export interface TokenPollResponse extends OAuthErrorResponse {
  access_token?: string
  interval?: number
}

export type TokenPoll = { kind: 'token'; token: string } | { kind: 'wait'; intervalSeconds: number }

export class ExpiredCodeError extends Error {
  constructor() {
    super(EXPIRED_CODE_MESSAGE)
  }
}

async function postForm<T>(url: string, fields: Record<string, string>, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body: new URLSearchParams(fields),
    signal
  })
  if (!response.ok) throw new Error(FAILED_MESSAGE)
  return (await response.json()) as T
}

export function interpretTokenPoll(response: TokenPollResponse, intervalSeconds: number): TokenPoll {
  if (response.access_token) return { kind: 'token', token: response.access_token }
  switch (response.error) {
    case 'authorization_pending':
      return { kind: 'wait', intervalSeconds }
    case 'slow_down':
      return { kind: 'wait', intervalSeconds: Math.max(intervalSeconds + SLOW_DOWN_PENALTY_SECONDS, response.interval ?? 0) }
    case 'expired_token':
      throw new ExpiredCodeError()
    case 'access_denied':
      throw new Error(DENIED_MESSAGE)
    default:
      throw new Error(FAILED_MESSAGE)
  }
}

export async function requestDeviceLogin(signal: AbortSignal): Promise<PendingDeviceLogin> {
  if (!GITHUB_OAUTH_CLIENT_ID) throw new Error(NOT_CONFIGURED_MESSAGE)
  const response = await postForm<DeviceCodeResponse>(
    DEVICE_CODE_URL,
    { client_id: GITHUB_OAUTH_CLIENT_ID, scope: REQUESTED_SCOPE },
    signal
  )
  if (response.error) throw new Error(FAILED_MESSAGE)
  return {
    login: {
      userCode: response.user_code,
      verificationUri: response.verification_uri,
      expiresAt: new Date(Date.now() + response.expires_in * MS_PER_SECOND).toISOString()
    },
    deviceCode: response.device_code,
    intervalSeconds: response.interval
  }
}

export async function waitForAccessToken(pending: PendingDeviceLogin, signal: AbortSignal): Promise<string> {
  const expiresAt = Date.parse(pending.login.expiresAt)
  let intervalSeconds = pending.intervalSeconds
  for (;;) {
    await delay(intervalSeconds * MS_PER_SECOND, undefined, { signal })
    if (Date.now() >= expiresAt) throw new ExpiredCodeError()
    let response: TokenPollResponse
    try {
      response = await postForm<TokenPollResponse>(
        ACCESS_TOKEN_URL,
        { client_id: GITHUB_OAUTH_CLIENT_ID, device_code: pending.deviceCode, grant_type: DEVICE_GRANT_TYPE },
        signal
      )
    } catch (error) {
      if (signal.aborted) throw error
      // A dropped connection only costs one poll; the code stays valid until it expires.
      console.warn('Login do GitHub: nova tentativa', error)
      continue
    }
    const poll = interpretTokenPoll(response, intervalSeconds)
    if (poll.kind === 'token') return poll.token
    intervalSeconds = poll.intervalSeconds
  }
}

export async function fetchAccount(credentials: GitHubCredentials): Promise<StorageAccount> {
  const user = await new GitHubClient(credentials).requestJson<{ login: string; avatar_url: string }>('GET', '/user')
  return { login: user.login, avatarUrl: user.avatar_url }
}
