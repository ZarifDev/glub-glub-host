import type { GroupInvite, LocalProfile, SessionPhase, SessionStatus } from '../shared/contract'
import { getServerDir } from './app-paths'
import { PlaySession } from './session/play-session'
import { findRadminIp } from './setup/radmin'
import { ensureRuntime } from './setup/server-jar'

const IDLE_STATUS: SessionStatus = { phase: 'idle', players: [] }
const ACTIVE_PHASES: SessionPhase[] = ['downloading', 'starting', 'hosting', 'saving', 'stopping']
const CLOSING_MESSAGE = 'Salvando o mundo'

interface Membership {
  invite: GroupInvite
  playerName: string
  token: string
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

const membershipKey = ({ invite, playerName, token }: Membership): string =>
  [invite.owner, invite.repo, invite.radminNetwork, invite.radminPassword, playerName, token].join('\n')

export class SessionController {
  private session?: PlaySession
  private sessionKey?: string
  private isWatching = false
  private stopping?: Promise<boolean>
  private status: SessionStatus = IDLE_STATUS

  constructor(private readonly sendStatus: (status: SessionStatus) => void) {}

  get currentStatus(): SessionStatus {
    return this.status
  }

  get isActive(): boolean {
    return ACTIVE_PHASES.includes(this.status.phase)
  }

  attach(profile: LocalProfile, token: string | undefined): void {
    if (this.isActive) return
    if (!profile.invite || !token) return this.detach()
    const membership = { invite: profile.invite, playerName: profile.playerName, token }
    if (this.session && this.sessionKey === membershipKey(membership)) return this.watch()
    this.detach()
    this.createSession(membership)
    this.watch()
  }

  detach(): void {
    this.session?.stopWatching()
    this.session = undefined
    this.sessionKey = undefined
    this.isWatching = false
    this.publish(IDLE_STATUS)
  }

  start(): void {
    if (!this.session) throw new Error('Entre em um grupo antes de jogar')
    if (this.isActive) return
    this.isWatching = false
    this.session.stopWatching()
    this.session.play().catch((error) => this.publishError(error))
  }

  stop(): Promise<boolean> {
    this.stopping ??= this.runStop().finally(() => {
      this.stopping = undefined
    })
    return this.stopping
  }

  private createSession(membership: Membership): void {
    const session = new PlaySession({
      ...membership,
      serverDir: getServerDir(),
      findRadminIp,
      ensureRuntime,
      publishStatus: (status) => {
        if (session === this.session) this.publish(status)
      }
    })
    this.session = session
    this.sessionKey = membershipKey(membership)
  }

  private watch(): void {
    if (this.isWatching || !this.session) return
    this.isWatching = true
    this.session.startWatching()
  }

  private async runStop(): Promise<boolean> {
    if (!this.session) return true
    if (this.isActive) this.publish({ ...this.status, phase: 'stopping', message: CLOSING_MESSAGE })
    try {
      await this.session.stop()
      this.watch()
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
    if (status.phase === 'idle') this.watch()
  }
}
