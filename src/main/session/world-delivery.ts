import { setTimeout as delay } from 'node:timers/promises'
import { RecoverableError } from '../../shared/describe-error'
import type { SessionStatus } from '../../shared/contract'
import { retryDelay } from '../sync/retry-backoff'
import { isUnsendableWorld, WorldMissingError, WorldStillOpenError } from '../sync/world-errors'
import type { WorldSync } from '../sync/world-sync'
import type { HostLease } from './host-lease'
import { timed } from './step-timing'

const SEND_RETRY_VISIBLE_AFTER_MS = 3 * 60_000
export const SAVING_MESSAGE = 'Enviando o mundo'
export const UNSENT_KEPT_MESSAGE = 'Mundo guardado, envio pendente'

type SendOutcome = { kind: 'sent' } | { kind: 'retry'; message?: string } | { kind: 'ended'; error: unknown }

export interface SendRun {
  abort: AbortController
  wake: AbortController
  attempt: Promise<SendOutcome>
  isStopRequested: boolean
  isWorldUntouched: boolean
}

export interface DeliverySession {
  lease: HostLease
  worldSync: WorldSync
  publishSaving(message: string, recovery: SessionStatus['recovery']): void
  onLeaseLost(): void
  releaseLease(): Promise<void>
  end(run: SendRun, error: unknown): void
}

/** Sends the world until it is up or cannot be, then tells the session with what it ends. */
export async function deliverWorld(run: SendRun, afterwards: unknown, session: DeliverySession): Promise<void> {
  const startedAt = Date.now()
  let isLockMarked = false
  for (let attempt = 1; ; attempt++) {
    run.attempt = sendOnce(run, attempt > 1, session)
    const outcome = await run.attempt
    if (outcome.kind === 'sent') return session.end(run, afterwards)
    // A server that ended before creating the world has nothing to send: only its crash, if any, is news.
    if (outcome.kind === 'ended') {
      const isNeverCreated = outcome.error instanceof WorldMissingError && (afterwards !== undefined || run.isWorldUntouched)
      return session.end(run, isNeverCreated ? afterwards : outcome.error)
    }
    isLockMarked ||= await markUnsentWorld(session)
    if (run.isStopRequested) return session.end(run, new RecoverableError(UNSENT_KEPT_MESSAGE, 'retry'))
    const recovery = Date.now() - startedAt > SEND_RETRY_VISIBLE_AFTER_MS ? 'retry' : undefined
    session.publishSaving(outcome.message ?? SAVING_MESSAGE, recovery)
    await waitForRetry(run, retryDelay(attempt))
    if (run.isStopRequested) return session.end(run, new RecoverableError(UNSENT_KEPT_MESSAGE, 'retry'))
  }
}

async function sendOnce(run: SendRun, isRetry: boolean, session: DeliverySession): Promise<SendOutcome> {
  try {
    // After a failure this PC may have been away long enough for someone else to take over.
    if (isRetry && !(await session.lease.renew())) session.onLeaseLost()
    run.abort.signal.throwIfAborted()
    await timed('enviar o mundo', () => session.worldSync.pushFinal(run.abort.signal))
    await session.lease.release()
    return { kind: 'sent' }
  } catch (error) {
    if (run.abort.signal.aborted) return { kind: 'ended', error: run.abort.signal.reason }
    if (isUnsendableWorld(error)) {
      await session.releaseLease()
      return { kind: 'ended', error }
    }
    console.warn('Mundo não enviado, nova tentativa', error)
    if (error instanceof WorldStillOpenError) return { kind: 'retry', message: error.message }
    return { kind: 'retry' }
  }
}

/** While the world is owed, others must not take the lock however old its heartbeat gets. */
async function markUnsentWorld(session: DeliverySession): Promise<boolean> {
  try {
    if (!(await session.lease.markUnsentWorld())) session.onLeaseLost()
    return true
  } catch (error) {
    console.warn('Trava não marcada, nova tentativa', error)
    return false
  }
}

async function waitForRetry(run: SendRun, delayMs: number): Promise<void> {
  const interrupt = AbortSignal.any([run.wake.signal, run.abort.signal])
  try {
    await delay(delayMs, undefined, { signal: interrupt })
  } catch (error) {
    if (!interrupt.aborted) throw error
  }
  run.wake = new AbortController()
}
