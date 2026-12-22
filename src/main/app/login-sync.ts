import { setTimeout as delay } from 'node:timers/promises'
import type { Group, LocalProfile } from '../../shared/contract'
import type { LoginFlow } from '../account/login-flow'
import type { ProfileStore } from '../account/profile-store'
import { openGroupStorage, type StorageCredentials } from '../group-storage/open-group-storage'
import { createGroupLease } from '../session/host-lease'
import { runSyncPass } from '../session/sync-pass'
import { retryDelay } from '../sync/retry-backoff'
import { hasUnsentWorld } from '../sync/sync-state'
import { WorldSync } from '../sync/world-sync'
import { isWorldOpen } from '../world/world-lock'
import { backupsDirFor } from './backups-dir'
import type { WorldLocation } from '../world/world-location'
import { getServerDir } from './app-paths'

// About 2 minutes of retries per group; whatever is still pending resumes when the app opens.
const ATTEMPTS_PER_GROUP = 4

export interface LoginSyncDeps {
  profiles: ProfileStore
  loginFlow: LoginFlow
  worldLocation: WorldLocation
}

interface Account {
  login: string
  credentials: StorageCredentials
  profile: LocalProfile
}

const NO_PROGRESS = { onProgress: () => undefined, onRateLimitWait: () => undefined }

function passOnce(group: Group, account: Account, deps: LoginSyncDeps, signal: AbortSignal): Promise<unknown> {
  const storage = openGroupStorage(group, account.credentials)
  const resolveWorldDir = () => deps.worldLocation.resolveWorldDir(group)
  const worldSync = new WorldSync({
    storage,
    serverDir: getServerDir(group),
    playerName: account.profile.playerName,
    listener: NO_PROGRESS,
    resolveWorldDir,
    readBackupLimit: async () => account.profile.settings.backupLimit,
    readBackupsDir: async () => backupsDirFor(group, account.profile.settings)
  })
  return runSyncPass(
    {
      worldSync,
      lease: createGroupLease(storage, account.login),
      playerName: account.profile.playerName,
      isWorldOpen: async () => isWorldOpen(await resolveWorldDir()),
      onAction: () => undefined
    },
    signal
  )
}

async function syncGroup(group: Group, account: Account, deps: LoginSyncDeps, signal: AbortSignal): Promise<void> {
  for (let attempt = 1; attempt <= ATTEMPTS_PER_GROUP; attempt++) {
    try {
      await passOnce(group, account, deps, signal)
      return
    } catch (error) {
      if (signal.aborted) throw error
      console.warn(`Sincronização no login falhou (${group.owner}/${group.name})`, error)
      if (attempt < ATTEMPTS_PER_GROUP) await delay(retryDelay(attempt), undefined, { signal })
    }
  }
}

/** One pass over every group, then done: the Windows sign-in launch exits right after it. */
export async function syncAllGroupsOnce(deps: LoginSyncDeps, signal: AbortSignal): Promise<void> {
  const profile = await deps.profiles.load()
  const credentials = await deps.loginFlow.loadCredentials()
  if (!profile.account || !credentials || !(await deps.worldLocation.findSavesDir())) return
  const account: Account = { login: profile.account.login, credentials, profile }
  for (const group of profile.groups) {
    const isOwed = await hasUnsentWorld(getServerDir(group))
    if (profile.settings.isAutoSyncEnabled || isOwed) await syncGroup(group, account, deps, signal)
  }
}
