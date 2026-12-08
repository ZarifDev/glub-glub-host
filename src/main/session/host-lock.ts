import type { HostLock } from '../../shared/contract'
import { GitHubClient } from '../github/github-client'
import { deleteRepoFile, isWriteConflict, readRepoFile, writeRepoFile } from '../github/repo-file'
import { LOCK_BRANCH, LOCK_FILE } from '../group/repo-layout'

export const LOCK_STALE_AFTER_MS = 20 * 60_000

const LOCK_LOCATION = { path: LOCK_FILE, branch: LOCK_BRANCH }

export interface StoredLock {
  lock: HostLock
  sha: string
}

export function isLockStale(lock: HostLock, now: Date): boolean {
  const ageMs = now.getTime() - Date.parse(lock.heartbeatAt)
  return !(ageMs <= LOCK_STALE_AFTER_MS)
}

export function isSameHost(lock: HostLock, other: HostLock): boolean {
  return lock.playerName === other.playerName && lock.radminIp === other.radminIp
}

/** host.json on the lock branch; the Contents API sha makes every write a compare-and-swap. */
export class HostLockStore {
  constructor(private readonly client: GitHubClient) {}

  async read(): Promise<StoredLock | undefined> {
    const file = await readRepoFile(this.client, LOCK_LOCATION)
    if (!file) return undefined
    return { lock: JSON.parse(file.content.toString('utf8')) as HostLock, sha: file.sha }
  }

  /** Returns the new sha, or undefined when someone else wrote the lock first. */
  async write(lock: HostLock, currentSha?: string): Promise<string | undefined> {
    try {
      return await writeRepoFile(this.client, {
        ...LOCK_LOCATION,
        content: Buffer.from(JSON.stringify(lock, null, 2)),
        message: `Host: ${lock.playerName}`,
        sha: currentSha
      })
    } catch (error) {
      if (isWriteConflict(error)) return undefined
      throw error
    }
  }

  async release(sha: string): Promise<void> {
    await deleteRepoFile(this.client, { ...LOCK_LOCATION, sha, message: 'Servidor livre' })
  }
}
