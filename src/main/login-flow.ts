import type { DeviceLogin, GitHubAccount } from '../shared/contract'
import { fetchAccount, requestDeviceLogin, waitForAccessToken, type PendingDeviceLogin } from './github/device-login'
import { clearToken, loadProfile, saveProfile, saveToken } from './profile-store'

const NO_LOGIN_MESSAGE = 'Inicie o login primeiro'

export class LoginFlow {
  private pending?: PendingDeviceLogin
  private abort?: AbortController

  async start(): Promise<DeviceLogin> {
    this.cancel()
    this.pending = await requestDeviceLogin()
    return this.pending.login
  }

  async finish(): Promise<GitHubAccount> {
    if (!this.pending) throw new Error(NO_LOGIN_MESSAGE)
    const abort = new AbortController()
    this.abort = abort
    const token = await waitForAccessToken(this.pending, abort.signal)
    const account = await fetchAccount(token)
    await saveToken(token)
    await saveProfile({ ...(await loadProfile()), account })
    this.pending = undefined
    return account
  }

  cancel(): void {
    this.abort?.abort()
    this.abort = undefined
    this.pending = undefined
  }

  async logout(): Promise<void> {
    this.cancel()
    await clearToken()
    const { account, ...profile } = await loadProfile()
    await saveProfile(profile)
  }
}
