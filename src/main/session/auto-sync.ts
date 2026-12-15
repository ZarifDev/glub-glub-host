import type { SyncStatus, TransferProgress } from '../../shared/contract'
import { describeError } from '../../shared/describe-error'
import { retryDelay } from '../sync/retry-backoff'
import type { SyncAction } from '../sync/sync-decision'
import { runSyncPass, type SyncPassDeps, type SyncPassOutcome } from './sync-pass'

const CANCEL_PAUSE_MS = 10 * 60_000
const CANCELED_MESSAGE = 'Cancelado, volta depois'
const CANCELED = new Error(CANCELED_MESSAGE)
const SUSPENDED = new Error('Pausado pelo jogo')

const ACTION_PHASES: Record<Exclude<SyncAction, 'none'>, SyncStatus['phase']> = {
  download: 'downloading',
  upload: 'uploading',
  'keep-copy': 'downloading'
}

export interface AutoSyncDeps extends Omit<SyncPassDeps, 'onAction'> {
  /** Gets the group's mods before every pass, even with sync off: without them nobody can join. */
  prepare(signal: AbortSignal): Promise<void>
  isEnabled(): Promise<boolean>
  readCheckIntervalMs(): Promise<number>
  publish(status: SyncStatus): void
}

interface RunningPass {
  abort: AbortController
  done: Promise<void>
}

/**
 * Keeps the local world in step with GitHub while the app runs and nobody hosts here: checks on a timer,
 * retries failures with a growing delay forever, and stays out of the way of the play session.
 */
export class AutoSync {
  private timer?: NodeJS.Timeout
  private running?: RunningPass
  private isStarted = false
  private isSuspended = false
  private failures = 0
  private status: SyncStatus = { phase: 'checking' }
  private conflictCopy?: string
  private details: Pick<SyncStatus, 'worldBytes' | 'lastUpload'> = {}
  private pausedUntil = 0
  private pendingWake = false

  constructor(private readonly deps: AutoSyncDeps) {}

  get isTransferring(): boolean {
    return this.running !== undefined && (this.status.phase === 'downloading' || this.status.phase === 'uploading')
  }

  start(): void {
    this.isStarted = true
    this.wake()
  }

  stop(): void {
    this.isStarted = false
    clearTimeout(this.timer)
    this.running?.abort.abort(SUSPENDED)
  }

  /** Checks now, unless a pass is already running or the session holds the world. */
  wake(): void {
    if (!this.isStarted || this.isSuspended) return
    if (this.running) this.pendingWake = true
    else this.schedule(0)
  }

  /** Stops any pass and waits until it let go of the world and the lock. */
  async suspend(): Promise<void> {
    this.isSuspended = true
    clearTimeout(this.timer)
    this.running?.abort.abort(SUSPENDED)
    await this.running?.done
    if (this.status.phase === 'downloading' || this.status.phase === 'uploading') this.publish({ phase: 'checking' })
  }

  resume(): void {
    this.isSuspended = false
    this.wake()
  }

  /**
   * Also called when the session's own upload is cancelled, so it is not restarted at once. Nothing is lost:
   * a cancelled upload is still a local change, found again after the pause.
   */
  async cancel(): Promise<void> {
    this.pausedUntil = Date.now() + CANCEL_PAUSE_MS
    this.publish({ phase: 'retrying', message: CANCELED_MESSAGE, retryAt: new Date(this.pausedUntil).toISOString() })
    this.running?.abort.abort(CANCELED)
    await this.running?.done
  }

  showProgress(progress: TransferProgress): void {
    if (this.isTransferring) this.publish({ phase: this.status.phase, progress })
  }

  showDownload(progress: TransferProgress): void {
    this.publish({ phase: 'downloading', progress })
  }

  private schedule(delayMs: number): void {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.startPass(), Math.max(delayMs, this.pausedUntil - Date.now()))
  }

  private startPass(): void {
    if (this.running || this.isSuspended || !this.isStarted) return
    this.pendingWake = false
    const abort = new AbortController()
    const running: RunningPass = { abort, done: Promise.resolve() }
    running.done = this.runPass(abort.signal).finally(() => {
      this.running = undefined
    })
    this.running = running
  }

  private async runPass(signal: AbortSignal): Promise<void> {
    const delayMs = await this.passAndPickDelay(signal)
    if (!this.isStarted || this.isSuspended) return
    if (this.pendingWake && !this.failures) this.schedule(0)
    else if (delayMs !== undefined) this.schedule(delayMs)
  }

  private async passAndPickDelay(signal: AbortSignal): Promise<number | undefined> {
    try {
      const outcome = await this.pass(signal)
      this.failures = 0
      this.showOutcome(outcome)
      if (!(await this.deps.isEnabled()) && outcome.kind !== 'waiting-world-closed' && !(await this.deps.worldSync.hasUnsentChanges())) return
      return await this.deps.readCheckIntervalMs()
    } catch (error) {
      if (signal.reason === SUSPENDED || signal.reason === CANCELED) return 0
      console.warn('Sincronização falhou, nova tentativa', error)
      const delayMs = retryDelay(++this.failures)
      this.publish({ phase: 'retrying', message: describeError(error), retryAt: new Date(Date.now() + delayMs).toISOString() })
      return delayMs
    }
  }

  private async pass(signal: AbortSignal): Promise<SyncPassOutcome> {
    if (await this.deps.isWorldOpen()) return { kind: 'waiting-world-closed' }
    try {
      await this.deps.prepare(signal)
    } catch (error) {
      // Mods that cannot update must not keep an owed world on this PC.
      if (signal.aborted || !(await this.deps.worldSync.hasUnsentChanges())) throw error
      console.warn('Mods não atualizados antes do envio', error)
    }
    return runSyncPass({ ...this.deps, onAction: (action) => this.publish({ phase: ACTION_PHASES[action] }) }, signal)
  }

  /** A conflict met when hosting starts is shown like one met in the background. */
  noteConflictCopy(folder: string): void {
    this.conflictCopy = folder
  }

  private showOutcome(outcome: SyncPassOutcome): void {
    if (outcome.kind !== 'done') return this.publish({ phase: outcome.kind })
    this.conflictCopy = outcome.conflictCopy ?? this.conflictCopy
    this.details = { worldBytes: outcome.worldBytes, lastUpload: outcome.lastUpload }
    // The copy stays on screen until the app restarts, so a conflict is never noticed only by chance.
    if (this.conflictCopy) return this.publish({ phase: 'conflict-saved', conflictCopy: this.conflictCopy })
    this.publish({ phase: 'up-to-date' })
  }

  private publish(status: SyncStatus): void {
    this.status = { ...this.details, ...status }
    this.deps.publish(this.status)
  }
}
