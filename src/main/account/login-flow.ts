import type { DeviceLogin, StorageAccount } from '../../shared/contract'
import type { GitHubCredentials } from '../github/client'
import { fetchAccount, requestDeviceLogin, waitForAccessToken, type PendingDeviceLogin } from '../github/device-login'
import type { ProfileStore } from './profile-store'
import type { TokenStore } from './token-store'

const NO_LOGIN_MESSAGE = 'Inicie o login primeiro'

export interface LoginFlowDeps {
  profiles: ProfileStore
  tokens: TokenStore
}

export class LoginFlow {
  private pending?: PendingDeviceLogin
  private abort = new AbortController()

  constructor(private readonly deps: LoginFlowDeps) {}

  async start(): Promise<DeviceLogin> {
    this.cancel()
    this.pending = await requestDeviceLogin(this.abort.signal)
    return this.pending.login
  }

  async finish(): Promise<StorageAccount> {
    if (!this.pending) throw new Error(NO_LOGIN_MESSAGE)
    const token = await waitForAccessToken(this.pending, this.abort.signal)
    const account = await fetchAccount(this.credentialsFor(token))
    await this.deps.tokens.save(token)
    await this.deps.profiles.update((profile) => ({ ...profile, account }))
    this.pending = undefined
    return account
  }

  cancel(): void {
    this.abort.abort()
    this.abort = new AbortController()
    this.pending = undefined
  }

  async logout(): Promise<void> {
    this.cancel()
    await this.forgetAccount()
  }

  async loadCredentials(): Promise<GitHubCredentials | undefined> {
    let token: string | undefined
    try {
      token = await this.deps.tokens.load()
    } catch (error) {
      // Damaged, or from another Windows account: signing in again writes a new one.
      console.warn('Token ilegível, saindo da conta', error)
      await this.forgetAccount()
    }
    return token === undefined ? undefined : this.credentialsFor(token)
  }

  private credentialsFor(token: string): GitHubCredentials {
    return {
      token,
      onUnauthorized: () => {
        this.forgetAccount().catch((error) => console.error('Conta não removida', error))
      }
    }
  }

  private async forgetAccount(): Promise<void> {
    await this.deps.tokens.clear()
    await this.deps.profiles.update(({ account: _account, photo: _photo, photoSource: _photoSource, ...profile }) => profile)
  }
}
