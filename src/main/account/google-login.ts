import { GOOGLE_OAUTH_CLIENT_ID } from '../../shared/google-oauth-app'
import type { DriveCredentials } from '../google-drive/drive-credentials'
import { authorizeWithGoogle, type GoogleApp } from '../google-drive/google-authorization'
import { fetchGoogleAccount, GoogleSession } from '../google-drive/google-session'
import type { ProfileStore } from './profile-store'
import type { TokenStore } from './token-store'

const NOT_CONFIGURED_MESSAGE = 'Login do Google não configurado'
const FAILED_MESSAGE = 'Login do Google falhou'
const GOOGLE_APP: GoogleApp = { clientId: GOOGLE_OAUTH_CLIENT_ID, clientSecret: import.meta.env['MAIN_VITE_GOOGLE_CLIENT_SECRET'] as string | undefined }

export interface GoogleLoginDeps {
  profiles: ProfileStore
  tokens: Pick<TokenStore, 'load' | 'save' | 'clear'>
  openBrowser(url: string): Promise<void>
  app?: GoogleApp
}

export class GoogleLogin {
  private abort = new AbortController()
  private session?: GoogleSession
  private readonly app: GoogleApp

  constructor(private readonly deps: GoogleLoginDeps) {
    this.app = deps.app ?? GOOGLE_APP
  }

  async signIn(): Promise<void> {
    if (!this.app.clientId) throw new Error(NOT_CONFIGURED_MESSAGE)
    this.cancel()
    const { signal } = this.abort
    const tokens = await authorizeWithGoogle(this.app, this.deps.openBrowser, signal)
    if (!tokens.refreshToken) throw new Error(FAILED_MESSAGE)
    const account = await fetchGoogleAccount(new GoogleSession('', this.app, tokens.refreshToken, () => undefined, tokens))
    signal.throwIfAborted()
    await this.deps.tokens.save(tokens.refreshToken)
    this.session = this.openSession(account.login, tokens.refreshToken)
    await this.deps.profiles.update((profile) => ({ ...profile, driveAccount: account }))
  }

  cancel(): void {
    this.abort.abort()
    this.abort = new AbortController()
  }

  async signOut(): Promise<void> {
    this.cancel()
    await this.forgetAccount()
  }

  /** The same object for as long as the sign-in lasts: it holds the access token and what was already read of each group. */
  async loadCredentials(): Promise<DriveCredentials | undefined> {
    const { driveAccount } = await this.deps.profiles.load()
    if (!driveAccount || !this.app.clientId) return undefined
    if (this.session?.login === driveAccount.login) return this.session
    try {
      const refreshToken = await this.deps.tokens.load()
      this.session = refreshToken === undefined ? undefined : this.openSession(driveAccount.login, refreshToken)
    } catch (error) {
      // Damaged, or from another Windows account: signing in again writes a new one.
      console.warn('Login do Google ilegível, saindo da conta', error)
      await this.forgetAccount()
    }
    return this.session
  }

  private openSession(login: string, refreshToken: string): GoogleSession {
    const session: GoogleSession = new GoogleSession(login, this.app, refreshToken, () => {
      // A late answer of an old sign-in must not take the new one away.
      if (this.session === session) this.forgetAccount().catch((error: unknown) => console.error('Conta do Google não removida', error))
    })
    return session
  }

  private async forgetAccount(): Promise<void> {
    this.session = undefined
    await this.deps.tokens.clear()
    await this.deps.profiles.update(({ driveAccount: _driveAccount, ...profile }) => profile)
  }
}
