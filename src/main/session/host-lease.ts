import type { HostLock } from '../../shared/contract'
import { RecoverableError } from '../../shared/describe-error'
import { isAmbiguousFailure, type GitHubClient } from '../github/client'
import { deleteRepoFile, isWriteConflict, readRepoFile, writeRepoFile } from '../github/repo-file'
import { LOCK_BRANCH, LOCK_FILE } from '../group/repo-layout'
import { SerialQueue } from '../storage/serial-queue'
import { MINECRAFT_PORT } from './minecraft/server-files'
import { isPortOpen } from './tcp-probe'

export const LOCK_STALE_AFTER_MS = 20 * 60_000
const PORT_PROBE_TIMEOUT_MS = 3_000
/** Locks taken only to upload a world carry no address: nobody serves there. */
export const NO_SERVER_ADDRESS = ''
const FORCED_RELEASE_MESSAGE = 'Trava liberada pelo dono'
const HEARTBEAT_INTERVAL_MS = 5 * 60_000
const LOCK_WRITE_ATTEMPTS = 3
const CLAIM_ATTEMPTS = 2
const LOCK_LOCATION = { path: LOCK_FILE, branch: LOCK_BRANCH }
const CLAIM_RACE_MESSAGE = 'Outro jogador está abrindo o servidor'
const RELEASE_MESSAGE = 'Servidor livre'
const HOST_ACTIVE_MESSAGE = 'Alguém está jogando nesse mundo'

/** `lock` is undefined when host.json exists but is unreadable; its sha still allows replacing it. */
export interface StoredLock {
  lock?: HostLock
  sha: string
}

export type LockFields = Pick<HostLock, 'playerName' | 'hasUnsentWorld' | 'network'> & { serverIp: string }

export type ClaimResult = { kind: 'claimed' } | { kind: 'taken'; lock: HostLock }

export const serverIpOf = (lock: HostLock): string => lock.serverIp ?? lock.radminIp

const isOwnLock = (lock: HostLock, login: string): boolean => lock.login.toLowerCase() === login.toLowerCase()

function isLockStale(lock: HostLock, serverNow: Date): boolean {
  const ageMs = serverNow.getTime() - Date.parse(lock.heartbeatAt)
  return !(ageMs <= LOCK_STALE_AFTER_MS)
}

/** A host still owing its world keeps the lock however old the heartbeat is. */
export const isLockHeld = (lock: HostLock, serverNow: Date): boolean => lock.hasUnsentWorld || !isLockStale(lock, serverNow)

function parseLock(content: Buffer): HostLock | undefined {
  try {
    const lock = JSON.parse(content.toString('utf8')) as HostLock
    return typeof lock.login === 'string' ? lock : undefined
  } catch (error) {
    console.warn('Trava ilegível', error)
    return undefined
  }
}

const encodeLock = (lock: HostLock): Buffer => Buffer.from(JSON.stringify(lock, null, 2))

export async function readLock(client: GitHubClient): Promise<StoredLock | undefined> {
  const file = await readRepoFile(client, LOCK_LOCATION)
  return file && { lock: parseLock(file.content), sha: file.sha }
}

/** Group changes that rewrite the repository wait until nobody hosts or owes the world. */
export async function assertNoActiveHost(client: GitHubClient): Promise<void> {
  const lock = (await readLock(client))?.lock
  if (lock && isLockHeld(lock, client.serverNow())) throw new Error(HOST_ACTIVE_MESSAGE)
}

export interface HostLeaseDeps {
  client: GitHubClient
  login: string
  /** A stale heartbeat may only mean the host lost GitHub while still serving over its network. */
  isServing(lock: HostLock): Promise<boolean>
}

/** For a lock stuck on a PC that is not coming back; the caller backs the world up first. */
export async function forceReleaseLock(client: GitHubClient): Promise<void> {
  const current = await readLock(client)
  if (current) await deleteRepoFile(client, { ...LOCK_LOCATION, sha: current.sha, message: FORCED_RELEASE_MESSAGE })
}

/** host.json on the lock branch. Every read and write goes through one queue, so heartbeats never race a release. */
export class HostLease {
  private readonly queue = new SerialQueue()
  private held?: StoredLock & { lock: HostLock }
  private heartbeat?: NodeJS.Timeout

  constructor(private readonly deps: HostLeaseDeps) {}

  get isHeld(): boolean {
    return this.held !== undefined
  }

  get heldLock(): HostLock | undefined {
    return this.held?.lock
  }

  /** The lock of someone else who still holds it, or undefined when the server is free or ours. */
  findRemoteHost(): Promise<HostLock | undefined> {
    return this.queue.run(async () => {
      const lock = (await readLock(this.deps.client))?.lock
      if (!lock || isOwnLock(lock, this.deps.login)) return undefined
      return (await this.isHeldByOther(lock)) ? lock : undefined
    })
  }

  claim(fields: LockFields): Promise<ClaimResult> {
    return this.queue.run(async () => {
      for (let attempt = 1; attempt <= CLAIM_ATTEMPTS; attempt++) {
        const current = await readLock(this.deps.client)
        const other = current?.lock && !isOwnLock(current.lock, this.deps.login) ? current.lock : undefined
        if (other && (await this.isHeldByOther(other))) return { kind: 'taken', lock: other }
        const lock: HostLock = { ...this.buildLock(fields), startedAt: this.deps.client.serverNow().toISOString() }
        const sha = await this.writeLock(lock, current?.sha)
        if (sha) {
          this.held = { lock, sha }
          return { kind: 'claimed' }
        }
      }
      const winner = (await readLock(this.deps.client))?.lock
      if (winner && !isOwnLock(winner, this.deps.login)) return { kind: 'taken', lock: winner }
      throw new RecoverableError(CLAIM_RACE_MESSAGE, 'retry')
    })
  }

  /** An upload lock of ours left by an app that died mid-upload; a fresh one may belong to this account on another PC. */
  releaseLeftoverUploadLock(): Promise<void> {
    return this.queue.run(async () => {
      const current = await readLock(this.deps.client)
      const lock = current?.lock
      if (!current || !lock || !isOwnLock(lock, this.deps.login) || serverIpOf(lock) !== NO_SERVER_ADDRESS) return
      if (!isLockStale(lock, this.deps.client.serverNow())) return
      await deleteRepoFile(this.deps.client, { ...LOCK_LOCATION, sha: current.sha, message: RELEASE_MESSAGE })
    })
  }

  startHeartbeat(onLost: () => void): void {
    this.stopHeartbeat()
    this.heartbeat = setInterval(() => {
      this.queue
        .run(() => this.rewrite({}))
        .then((isKept) => {
          if (!isKept) onLost()
        })
        .catch((error) => console.warn('Trava não renovada, nova tentativa no próximo ciclo', error))
    }, HEARTBEAT_INTERVAL_MS)
  }

  stopHeartbeat(): void {
    clearInterval(this.heartbeat)
    this.heartbeat = undefined
  }

  /** Resolves false when the lock turned out to belong to someone else. */
  markUnsentWorld(): Promise<boolean> {
    return this.queue.run(() => this.rewrite({ hasUnsentWorld: true }))
  }

  release(): Promise<void> {
    this.stopHeartbeat()
    return this.queue.run(async () => {
      for (let attempt = 1; this.held; attempt++) {
        try {
          await deleteRepoFile(this.deps.client, { ...LOCK_LOCATION, sha: this.held.sha, message: RELEASE_MESSAGE })
          this.held = undefined
        } catch (error) {
          const isRecoverable = isWriteConflict(error) || isAmbiguousFailure(error)
          if (!isRecoverable || attempt === LOCK_WRITE_ATTEMPTS) throw error
          await this.adoptCurrentIfOwn()
        }
      }
    })
  }

  private async isHeldByOther(lock: HostLock): Promise<boolean> {
    return isLockHeld(lock, this.deps.client.serverNow()) || this.deps.isServing(lock)
  }

  private buildLock(fields: LockFields): HostLock {
    return { ...fields, radminIp: fields.serverIp, login: this.deps.login, heartbeatAt: this.deps.client.serverNow().toISOString() }
  }

  private async rewrite(change: Partial<LockFields>): Promise<boolean> {
    for (let attempt = 1; attempt <= CLAIM_ATTEMPTS && this.held; attempt++) {
      const lock = this.buildLock({ ...this.held.lock, serverIp: serverIpOf(this.held.lock), ...change })
      const sha = await this.writeLock(lock, this.held.sha)
      if (sha) {
        this.held = { lock, sha }
        return true
      }
      await this.adoptCurrentIfOwn()
    }
    return this.held !== undefined
  }

  /** After a conflict: still ours means an earlier write landed unseen; otherwise the lock is lost. */
  private async adoptCurrentIfOwn(): Promise<void> {
    const current = await readLock(this.deps.client)
    this.held = current?.lock && isOwnLock(current.lock, this.deps.login) ? { lock: current.lock, sha: current.sha } : undefined
  }

  /** Returns the new sha, or undefined when someone else wrote first. An unanswered write is settled by reading it back. */
  private async writeLock(lock: HostLock, expectedSha: string | undefined): Promise<string | undefined> {
    const content = encodeLock(lock)
    for (let attempt = 1; ; attempt++) {
      try {
        return (await writeRepoFile(this.deps.client, { ...LOCK_LOCATION, content, sha: expectedSha, message: `Host: ${lock.playerName}` })).sha
      } catch (error) {
        if (isWriteConflict(error)) return undefined
        if (!isAmbiguousFailure(error) || attempt === LOCK_WRITE_ATTEMPTS) throw error
        const current = await readRepoFile(this.deps.client, LOCK_LOCATION)
        if (current?.content.equals(content)) return current.sha
        if (current?.sha !== expectedSha) return undefined
      }
    }
  }
}

async function isServing(lock: HostLock, isNetworkPeerOnline: (ip: string) => boolean): Promise<boolean> {
  const ip = serverIpOf(lock)
  if (ip === NO_SERVER_ADDRESS) return false
  // Without a TUN device the virtual IP cannot be probed; the host's node still in the network stands in for its server.
  if (lock.network === 'easytier') return isNetworkPeerOnline(ip)
  return isPortOpen(ip, MINECRAFT_PORT, PORT_PROBE_TIMEOUT_MS)
}

/** A stale heartbeat may only mean the host lost GitHub while still serving, so the host is looked for on its network. */
export const createGroupLease = (client: GitHubClient, login: string, isNetworkPeerOnline: (ip: string) => boolean): HostLease =>
  new HostLease({ client, login, isServing: (lock) => isServing(lock, isNetworkPeerOnline) })
