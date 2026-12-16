import type { HostLock } from '../../shared/contract'
import { RecoverableError } from '../../shared/describe-error'
import { isUploadLock } from '../../shared/host-lock'
import { isAmbiguousFailure, type GitHubClient } from '../github/client'
import { deleteRepoFile, isWriteConflict, readRepoFile, writeRepoFile } from '../github/repo-file'
import { LOCK_BRANCH, LOCK_FILE } from '../group/repo-layout'
import { SerialQueue } from '../storage/serial-queue'
import { MINECRAFT_PORT } from './minecraft/server-files'
import { isPortOpen } from './tcp-probe'

export const LOCK_STALE_AFTER_MS = 20 * 60_000
// Time for a PC that lost power or internet to come back with the world it still owes.
export const UNSENT_WORLD_GRACE_MS = 2 * 60 * 60_000
const PORT_PROBE_TIMEOUT_MS = 3_000
const HOST_LOOKUP_TIMEOUT_MS = 8_000
const HEARTBEAT_INTERVAL_MS = 5 * 60_000
// Someone is waiting on the other side, so requests are looked for far more often than the lock is renewed.
const CLOSE_POLL_MS = 15_000
const LOCK_WRITE_ATTEMPTS = 3
const CLAIM_ATTEMPTS = 2
const LOCK_LOCATION = { path: LOCK_FILE, branch: LOCK_BRANCH }
const CLAIM_RACE_MESSAGE = 'Outro jogador está abrindo o servidor'
const RELEASE_MESSAGE = 'Servidor livre'
const CLOSE_NOT_SENT_MESSAGE = 'Pedido não enviado'
const HOST_ACTIVE_MESSAGE = 'Alguém está jogando nesse mundo'

/** `lock` is undefined when host.json exists but is unreadable; its sha still allows replacing it. */
export interface StoredLock {
  lock?: HostLock
  sha: string
}

export type LockFields = Pick<HostLock, 'playerName' | 'radminIp' | 'relayAddress' | 'tunnel' | 'hasBridge' | 'acceptsClose' | 'hasUnsentWorld'>

export type ClaimResult = { kind: 'claimed' } | { kind: 'taken'; lock: HostLock }

const isOwnLock = (lock: HostLock, login: string): boolean => lock.login.toLowerCase() === login.toLowerCase()

function isLockStale(lock: HostLock, serverNow: Date, staleAfterMs = LOCK_STALE_AFTER_MS): boolean {
  const ageMs = serverNow.getTime() - Date.parse(lock.heartbeatAt)
  return !(ageMs <= staleAfterMs)
}

/** A host still owing its world keeps the lock longer, but never for good: what it did not send stays backed up on its PC. */
export const isLockHeld = (lock: HostLock, serverNow: Date): boolean =>
  !isLockStale(lock, serverNow, lock.hasUnsentWorld ? UNSENT_WORLD_GRACE_MS : LOCK_STALE_AFTER_MS)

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

export async function readLock(client: GitHubClient, signal?: AbortSignal): Promise<StoredLock | undefined> {
  const file = await readRepoFile(client, LOCK_LOCATION, signal)
  return file && { lock: parseLock(file.content), sha: file.sha }
}

/** Group changes that rewrite the repository wait until nobody hosts or owes the world. */
export async function isHostActive(client: GitHubClient, signal?: AbortSignal): Promise<boolean> {
  const lock = (await readLock(client, signal))?.lock
  return lock !== undefined && isLockHeld(lock, client.serverNow())
}

export async function assertNoActiveHost(client: GitHubClient): Promise<void> {
  if (await isHostActive(client)) throw new Error(HOST_ACTIVE_MESSAGE)
}

export interface HostLeaseDeps {
  client: GitHubClient
  login: string
  /** A stale heartbeat may only mean the host lost internet while still serving over Radmin. */
  isServing(lock: HostLock): Promise<boolean>
}

/** host.json on the lock branch. Every read and write goes through one queue, so heartbeats never race a release. */
export class HostLease {
  private readonly queue = new SerialQueue()
  private held?: StoredLock & { lock: HostLock }
  private heartbeat?: NodeJS.Timeout
  private closeWatch?: NodeJS.Timeout
  /** Kept apart so a write GitHub refused is made again at the next heartbeat. */
  private addresses: Pick<HostLock, 'relayAddress' | 'tunnel' | 'hasBridge'> = {}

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
      const lock = (await readLock(this.deps.client, AbortSignal.timeout(HOST_LOOKUP_TIMEOUT_MS)))?.lock
      if (!lock || isOwnLock(lock, this.deps.login)) return undefined
      return (await this.isHeldByOther(lock)) ? lock : undefined
    })
  }

  claim(fields: LockFields): Promise<ClaimResult> {
    return this.queue.run(async () => {
      this.addresses = {}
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
      if (!current || !lock || !isOwnLock(lock, this.deps.login) || !isUploadLock(lock)) return
      if (!isLockStale(lock, this.deps.client.serverNow())) return
      await deleteRepoFile(this.deps.client, { ...LOCK_LOCATION, sha: current.sha, message: RELEASE_MESSAGE })
    })
  }

  /** Asks the other PC that holds the lock to close its server. */
  requestClose(host: Pick<HostLock, 'login' | 'startedAt'>): Promise<void> {
    return this.queue.run(async () => {
      for (let attempt = 1; attempt <= LOCK_WRITE_ATTEMPTS; attempt++) {
        const current = await readLock(this.deps.client)
        const lock = current?.lock
        if (!current || !lock?.acceptsClose || isOwnLock(lock, this.deps.login) ||
            !host.startedAt || lock.login !== host.login || lock.startedAt !== host.startedAt) {
          throw new Error(CLOSE_NOT_SENT_MESSAGE)
        }
        // Against the heartbeat of the host, the read is simply made again.
        if (await this.writeLock({ ...lock, closeRequestedBy: this.deps.login }, current.sha)) return
      }
      throw new RecoverableError(CLOSE_NOT_SENT_MESSAGE, 'retry')
    })
  }

  /** Read without adopting the lock: the next write settles that, and a late read must not undo it. */
  private findCloseRequest(): Promise<string | undefined> {
    return this.queue.run(async () => {
      if (!this.held) return undefined
      const lock = (await readLock(this.deps.client))?.lock
      return lock && isOwnLock(lock, this.deps.login) ? lock.closeRequestedBy : undefined
    })
  }

  startHeartbeat(onLost: () => void, onCloseRequest?: (login: string) => void): void {
    this.stopHeartbeat()
    if (onCloseRequest) {
      this.closeWatch = setInterval(() => {
        this.findCloseRequest()
          .then((login) => login && onCloseRequest(login))
          .catch((error) => console.warn('Pedido de fechar não lido', error))
      }, CLOSE_POLL_MS)
    }
    this.heartbeat = setInterval(() => {
      this.renew()
        .then((isKept) => {
          if (!isKept) onLost()
        })
        .catch((error) => console.warn('Trava não renovada, nova tentativa no próximo ciclo', error))
    }, HEARTBEAT_INTERVAL_MS)
  }

  stopHeartbeat(): void {
    clearInterval(this.heartbeat)
    clearInterval(this.closeWatch)
    this.heartbeat = undefined
  }

  /** False when someone else took the lock while this PC was away. */
  renew(): Promise<boolean> {
    return this.queue.run(() => this.rewrite({}))
  }

  /** Spare ways to this server, known only after it opens. */
  announce(addresses: Pick<HostLock, 'relayAddress' | 'tunnel' | 'hasBridge'>): Promise<boolean> {
    this.addresses = { ...this.addresses, ...addresses }
    return this.queue.run(() => this.rewrite({}))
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
    return { ...fields, login: this.deps.login, heartbeatAt: this.deps.client.serverNow().toISOString() }
  }

  private async rewrite(change: Partial<LockFields>): Promise<boolean> {
    for (let attempt = 1; attempt <= CLAIM_ATTEMPTS && this.held; attempt++) {
      const lock = this.buildLock({ ...this.held.lock, ...this.addresses, ...change })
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

/** A stale heartbeat may only mean the host lost internet while still serving over Radmin, so the port is probed. */
export const createGroupLease = (client: GitHubClient, login: string): HostLease =>
  new HostLease({
    client,
    login,
    isServing: async (lock) => !isUploadLock(lock) && (await isPortOpen(lock.radminIp, MINECRAFT_PORT, PORT_PROBE_TIMEOUT_MS))
  })
