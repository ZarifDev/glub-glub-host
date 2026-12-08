import { setTimeout as delay } from 'node:timers/promises'
import type { DeviceLogin, GitHubAccount } from '../../shared/contract'
import { GitHubClient } from './github-client'
import { GITHUB_OAUTH_CLIENT_ID } from './oauth-app'

const DEVICE_CODE_URL = 'https://github.com/login/device/code'
const ACCESS_TOKEN_URL = 'https://github.com/login/oauth/access_token'
const DEVICE_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code'
const REQUESTED_SCOPE = 'repo'
const SLOW_DOWN_PENALTY_SECONDS = 5
const EXPIRED_MESSAGE = 'Código expirou, tente de novo'

export interface PendingDeviceLogin {
  login: DeviceLogin
  deviceCode: string
  intervalSeconds: number
}

interface OAuthErrorResponse {
  error?: string
  error_description?: string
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

const describeOAuthError = (response: OAuthErrorResponse): string =>
  `Login do GitHub falhou: ${response.error_description ?? response.error}`

async function postForm<T>(url: string, fields: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body: new URLSearchParams(fields),
    signal
  })
  if (!response.ok) throw new Error(`Login do GitHub falhou (${response.status})`)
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
      throw new Error(EXPIRED_MESSAGE)
    case 'access_denied':
      throw new Error('Login cancelado')
    default:
      throw new Error(describeOAuthError(response))
  }
}

export async function requestDeviceLogin(): Promise<PendingDeviceLogin> {
  if (!GITHUB_OAUTH_CLIENT_ID) throw new Error('Login do GitHub ainda não configurado')
  const response = await postForm<DeviceCodeResponse>(DEVICE_CODE_URL, {
    client_id: GITHUB_OAUTH_CLIENT_ID,
    scope: REQUESTED_SCOPE
  })
  if (response.error) throw new Error(describeOAuthError(response))
  return {
    login: {
      userCode: response.user_code,
      verificationUri: response.verification_uri,
      expiresAt: new Date(Date.now() + response.expires_in * 1000).toISOString()
    },
    deviceCode: response.device_code,
    intervalSeconds: response.interval
  }
}

export async function waitForAccessToken(pending: PendingDeviceLogin, signal: AbortSignal): Promise<string> {
  const expiresAt = Date.parse(pending.login.expiresAt)
  let intervalSeconds = pending.intervalSeconds
  for (;;) {
    await delay(intervalSeconds * 1000, undefined, { signal })
    if (Date.now() >= expiresAt) throw new Error(EXPIRED_MESSAGE)
    let response: TokenPollResponse
    try {
      response = await postForm<TokenPollResponse>(
        ACCESS_TOKEN_URL,
        { client_id: GITHUB_OAUTH_CLIENT_ID, device_code: pending.deviceCode, grant_type: DEVICE_GRANT_TYPE },
        signal
      )
    } catch (error) {
      // A dropped connection only costs one poll; the code stays valid until it expires.
      if (signal.aborted) throw error
      continue
    }
    const poll = interpretTokenPoll(response, intervalSeconds)
    if (poll.kind === 'token') return poll.token
    intervalSeconds = poll.intervalSeconds
  }
}

export async function fetchAccount(token: string): Promise<GitHubAccount> {
  const user = await new GitHubClient(token).requestJson<{ login: string; avatar_url: string }>('GET', '/user')
  return { login: user.login, avatarUrl: user.avatar_url }
}
