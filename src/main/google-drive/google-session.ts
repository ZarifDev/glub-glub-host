import { createHash } from 'node:crypto'
import type { StorageAccount } from '../../shared/contract'
import type { DriveCredentials } from './drive-credentials'
import { refreshTokens, SignInExpiredError, type GoogleApp, type GoogleTokens } from './google-authorization'
import { GoogleClient } from './google-client'

const ABOUT_URL = 'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,photoLink)'
// Renewed a little early, so a token never runs out on the way.
const EXPIRY_MARGIN_MS = 60_000

/** One sign-in: keeps the hourly access token in memory and asks for the next one, once for however many wait for it. */
export class GoogleSession implements DriveCredentials {
  readonly kind = 'google-drive'
  readonly sessionId: string
  private renewal?: Promise<GoogleTokens>

  constructor(
    readonly login: string,
    private readonly app: GoogleApp,
    private readonly refreshToken: string,
    readonly onUnauthorized: () => void,
    private tokens?: GoogleTokens
  ) {
    this.sessionId = createHash('sha256').update(refreshToken).digest('hex')
  }

  async readAccessToken({ isRefreshForced = false } = {}): Promise<string> {
    if (this.tokens && !isRefreshForced && this.tokens.expiresAt - EXPIRY_MARGIN_MS > Date.now()) return this.tokens.accessToken
    this.renewal ??= refreshTokens(this.app, this.refreshToken).finally(() => (this.renewal = undefined))
    try {
      this.tokens = await this.renewal
      return this.tokens.accessToken
    } catch (error) {
      if (error instanceof SignInExpiredError) this.onUnauthorized()
      throw error
    }
  }
}

export async function fetchGoogleAccount(credentials: DriveCredentials): Promise<StorageAccount> {
  const { user } = await new GoogleClient(credentials).requestJson<{ user: { emailAddress: string; photoLink?: string } }>('GET', ABOUT_URL)
  return { login: user.emailAddress, avatarUrl: user.photoLink ?? '' }
}
