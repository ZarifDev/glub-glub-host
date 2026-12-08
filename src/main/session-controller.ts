import type { LocalProfile, SessionPhase, SessionStatus } from '../shared/contract'
import { getServerDir } from './app-paths'
import { PlaySession } from './session/play-session'
import { findRadminIp } from './setup/radmin'
import { ensureRuntime } from './setup/server-jar'

const IDLE_STATUS: SessionStatus = { phase: 'idle', players: [] }
const ACTIVE_PHASES: SessionPhase[] = ['downloading', 'starting', 'hosting', 'saving', 'stopping']
const CLOSING_MESSAGE = 'Salvando o mundo'

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export class SessionController {
  private session?: PlaySession
  private stopping?: Promise<boolean>
  private status: SessionStatus = IDLE_STATUS

  constructor(private readonly sendStatus: (status: SessionStatus) => void) {}

  get currentStatus(): SessionStatus {
    return this.status
  }

  get isActive(): boolean {
    return ACTIVE_PHASES.includes(this.status.phase)
  }

  start(profile: LocalProfile): void {
    if (!profile.invite) throw new Error('Entre em um grupo antes de jogar')
    if (this.isActive) return

    this.session = new PlaySession({
      invite: profile.invite,
      playerName: profile.playerName,
      serverDir: getServerDir(),
      findRadminIp,
      ensureRuntime,
      publishStatus: (status) => this.publish(status)
    })
    this.session.play().catch((error) => this.publishError(error))
  }

  stop(): Promise<boolean> {
    this.stopping ??= this.runStop().finally(() => {
      this.stopping = undefined
    })
    return this.stopping
  }

  private async runStop(): Promise<boolean> {
    if (!this.session) return true
    this.publish({ ...this.status, phase: 'stopping', message: CLOSING_MESSAGE })
    try {
      await this.session.stop()
      return true
    } catch (error) {
      this.publishError(error)
      return false
    }
  }

  private publishError(error: unknown): void {
    this.publish({ phase: 'error', message: describeError(error), players: [] })
  }

  private publish(status: SessionStatus): void {
    this.status = status
    this.sendStatus(status)
  }
}
