import type { StorageKind, StoredRepo } from '../../shared/contract'
import { storageKindOf } from '../../shared/storage-account'
import type { StorageCredentials } from '../group-storage/open-group-storage'
import type { GoogleLogin } from './google-login'
import type { LoginFlow } from './login-flow'

/** The sign-ins of this PC, one for each place a group can be kept. */
export class Accounts {
  constructor(
    private readonly github: LoginFlow,
    private readonly google: GoogleLogin
  ) {}

  loadCredentials(kind: StorageKind): Promise<StorageCredentials | undefined> {
    return kind === 'google-drive' ? this.google.loadCredentials() : this.github.loadCredentials()
  }

  loadCredentialsFor(repo: StoredRepo): Promise<StorageCredentials | undefined> {
    return this.loadCredentials(storageKindOf(repo))
  }

  async signOut(kind: StorageKind): Promise<void> {
    await (kind === 'google-drive' ? this.google.signOut() : this.github.logout())
  }

  cancelSignIn(): void {
    this.github.cancel()
    this.google.cancel()
  }
}
