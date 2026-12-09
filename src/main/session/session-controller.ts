import type { GitHubAccount, Group, LocalProfile, SessionPhase, SessionStatus } from '../../shared/contract'
import { IDLE_SESSION_STATUS } from '../../shared/initial-states'
import { findActiveGroup } from '../../shared/world-repo'
import type { GitHubCredentials } from '../github/client'
import type { PlaySession } from './play-session'

const ACTIVE_PHASES: SessionPhase[] = ['checking', 'downloading', 'starting', 'hosting', 'saving', 'stopping']
const NO_GROUP_MESSAGE = 'Entre em um grupo antes de jogar'

export interface Membership {
  profile: LocalProfile
  group: Group
  account: GitHubAccount
  credentials: GitHubCredentials
}

export interface SessionControllerDeps {
  publishStatus(status: SessionStatus): void
  createSession(membership: Membership, publishStatus: (status: SessionStatus) => void): PlaySession
}

export function membershipOf(profile: LocalProfile, credentials: GitHubCredentials | undefined): Membership | undefined {
  const group = findActiveGroup(profile)
  const { account } = profile
  if (!group || !account || !credentials) return undefined
  return { profile, group, account, credentials }
}

const membershipKey = ({ profile, group, account, credentials }: Membership): string =>
  [group.owner, group.name, account.login, profile.playerName, credentials.token].join('\n')

/** Keeps one play session for the current group, account and player name. */
export class SessionController {
  private session?: PlaySession
  private sessionKey?: string
  private status: SessionStatus = IDLE_SESSION_STATUS

  constructor(private readonly deps: SessionControllerDeps) {}

  get isActive(): boolean {
    return ACTIVE_PHASES.includes(this.status.phase)
  }

  attach(membership: Membership | undefined): void {
    if (this.isActive || this.session?.isBusy) return
    const key = membership && membershipKey(membership)
    if (key === this.sessionKey) return
    this.session?.close()
    this.session = undefined
    this.sessionKey = key
    this.publish(IDLE_SESSION_STATUS)
    if (!membership) return
    const session = this.deps.createSession(membership, (status) => {
      if (session === this.session) this.publish(status)
    })
    this.session = session
    session.open()
  }

  /** Progress and failures arrive through the published status, so the call returns at once. */
  play(): void {
    if (!this.session) throw new Error(NO_GROUP_MESSAGE)
    void this.session.play()
  }

  async stop(): Promise<void> {
    await this.session?.stop()
  }

  killServer(): void {
    this.session?.killServer()
  }

  private publish(status: SessionStatus): void {
    this.status = status
    this.deps.publishStatus(status)
  }
}
