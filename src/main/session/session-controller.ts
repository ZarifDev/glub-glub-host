import type { GitHubAccount, Group, HostingMode, HostLock, KnownServerState, LocalProfile, SessionStatus, SyncStatus, WorldRepo } from '../../shared/contract'
import { CHECKING_SYNC_STATUS, IDLE_SESSION_STATUS, LOOKING_SESSION_STATUS } from '../../shared/initial-states'
import { isActivePhase, isHostStatusPending } from '../../shared/session-phases'
import { findActiveGroup, isSameRepo } from '../../shared/world-repo'
import type { GitHubCredentials } from '../github/client'
import type { PlaySession } from './play-session'
import type { ServerAvailabilityStore } from './server-availability'

const NO_GROUP_MESSAGE = 'Entre em um grupo antes de jogar'
export const SESSION_ACTIVE_MESSAGE = 'Pare o servidor antes'

export interface Membership {
  profile: LocalProfile
  group: Group
  account: GitHubAccount
  credentials: GitHubCredentials
}

export interface SessionPublishers {
  publishStatus(status: SessionStatus): void
  publishSyncStatus(status: SyncStatus): void
}

export interface SessionControllerDeps extends SessionPublishers {
  availability: Pick<ServerAvailabilityStore, 'read' | 'save'>
  createSession(membership: Membership, publishers: SessionPublishers): PlaySession
}

export function membershipOf(profile: LocalProfile, credentials: GitHubCredentials | undefined): Membership | undefined {
  const group = findActiveGroup(profile)
  const { account } = profile
  if (!group || !account || !credentials) return undefined
  return { profile, group, account, credentials }
}

const membershipKey = ({ profile, group, account, credentials }: Membership): string =>
  [group.owner, group.name, account.login, profile.playerName, credentials.token].join('\n')

const THROUGH_APP_PREFIX = 'localhost'
const serverStateKey = ({ owner, name }: WorldRepo): string => `${owner}/${name}`.toLowerCase()

function lookingStatus(known?: KnownServerState): SessionStatus {
  if (!known) return LOOKING_SESSION_STATUS
  return { ...LOOKING_SESSION_STATUS, lastKnownAvailability: known.availability, lastKnownCloseAction: known.closeAction }
}

const knownCloseAction = (host?: HostLock): KnownServerState['closeAction'] =>
  host?.radminIp && host.acceptsClose ? (host.closeRequestedBy ? 'closing' : 'close') : undefined

/** Keeps one play session for the current group, account and player name. */
export class SessionController {
  private session?: PlaySession
  private sessionKey?: string
  private sessionRepo?: WorldRepo
  private status: SessionStatus = IDLE_SESSION_STATUS
  private readonly knownServers = new Map<string, KnownServerState>()
  private readonly sessionViews = new Map<string, Pick<SessionStatus, 'lastKnownAddress' | 'recovery'>>()
  private readonly syncViews = new Map<string, SyncStatus>()

  constructor(private readonly deps: SessionControllerDeps) {}

  /** Also true while a session works in the background, such as resuming an unsent world. */
  get isHostingLocally(): boolean {
    return this.status.phase === 'hosting' || this.status.phase === 'starting'
  }

  get isActive(): boolean {
    return isActivePhase(this.status.phase) || Boolean(this.session?.isBusy)
  }

  get isRemoteHostPresent(): boolean {
    return this.status.phase === 'remote-host'
  }

  /** The game reaches the host through this app, so closing it would cut the way in. */
  get isJoinedThroughApp(): boolean {
    return this.status.phase === 'remote-host' && Boolean(this.status.hostAddress?.startsWith(THROUGH_APP_PREFIX))
  }

  get isCarryingGame(): boolean {
    return this.session?.isCarryingGame ?? false
  }

  rememberRemoteActivity(repo: WorldRepo, host?: HostLock): void {
    if (this.sessionRepo && isSameRepo(this.sessionRepo, repo)) return
    const key = serverStateKey(repo)
    this.sessionViews.set(key, { ...this.sessionViews.get(key), lastKnownAddress: host?.radminIp || undefined })
    this.rememberAvailability(repo, { availability: host ? 'open' : 'closed', closeAction: knownCloseAction(host) })
  }

  attach(membership: Membership | undefined): void {
    if (this.isActive) return
    const key = membership && membershipKey(membership)
    if (key === this.sessionKey) return
    this.session?.close()
    this.session = undefined
    this.sessionKey = key
    const group = membership?.group
    const repo = group && { owner: group.owner, name: group.name }
    this.sessionRepo = repo
    const groupKey = repo && serverStateKey(repo)
    const known = groupKey ? this.knownServers.get(groupKey) : undefined
    const view = groupKey ? this.sessionViews.get(groupKey) : undefined
    this.publish(membership ? { ...lookingStatus(known), ...view } : IDLE_SESSION_STATUS)
    this.publishSync(CHECKING_SYNC_STATUS)
    if (!membership) return
    const session = this.deps.createSession(membership, {
      publishStatus: (status) => {
        if (session === this.session) this.publish(status)
      },
      publishSyncStatus: (status) => {
        if (session === this.session) this.publishSync(status)
      }
    })
    this.session = session
    if (!known) {
      void this.deps.availability.read(membership.group).then((saved) => {
        if (session !== this.session || !isHostStatusPending(this.status) || !saved) return
        this.knownServers.set(serverStateKey(membership.group), saved)
        this.publish({
          ...lookingStatus(saved),
          ...view,
          isLookingForHost: this.status.isLookingForHost,
          isHostStatusUnavailable: this.status.isHostStatusUnavailable
        })
      }).catch((error: unknown) => console.warn('Último estado do servidor não lido', error))
    }
    session.open()
  }

  assertIdle(): void {
    if (this.isActive) throw new Error(SESSION_ACTIVE_MESSAGE)
  }

  /** Closes the session so its group folder can move; the next profile change attaches a new one. */
  detach(): void {
    this.assertIdle()
    this.attach(undefined)
  }

  /** Progress and failures arrive through the published status, so the call returns at once. */
  play(repo: WorldRepo, mode?: HostingMode): void {
    void this.sessionOf(repo).play(mode)
  }

  async stop(repo: WorldRepo): Promise<void> {
    await this.sessionOf(repo).stop()
  }

  private sessionOf(repo: WorldRepo): PlaySession {
    if (!this.session || !this.sessionRepo || !isSameRepo(this.sessionRepo, repo)) throw new Error(NO_GROUP_MESSAGE)
    return this.session
  }

  async closeRemoteServer(repo: WorldRepo, host: Pick<HostLock, 'login' | 'startedAt'>): Promise<void> {
    await this.sessionOf(repo).closeRemoteServer(repo, host)
  }

  async shutdown(): Promise<void> {
    await this.session?.shutdown()
  }

  async cancelTransfer(): Promise<void> {
    await this.session?.cancelTransfer()
  }

  wakeSync(): void {
    this.session?.wakeSync()
  }

  killServer(): void {
    this.session?.killServer()
  }

  private publish(status: SessionStatus): void {
    this.status = status
    const repo = this.sessionRepo
    const key = repo && serverStateKey(repo)
    if (key && status.isHostStatusUnavailable) {
      const known = this.knownServers.get(key)
      this.deps.publishStatus({ ...lookingStatus(known), ...this.sessionViews.get(key), ...status, isLookingForHost: false, repo })
      return
    }
    this.deps.publishStatus({ ...status, repo })
    if (!repo || !key || status.isLookingForHost) return

    const remote = status.phase === 'remote-host' ? status.host : undefined
    this.sessionViews.set(key, { lastKnownAddress: remote?.radminIp || undefined, recovery: status.recovery })
    const isOpen = status.phase === 'hosting' || Boolean(remote?.radminIp && status.hostAddress && status.isHostReachable !== false)
    const availability = isOpen ? 'open' : status.phase === 'idle' ? 'closed' : undefined
    if (!availability) return

    this.rememberAvailability(repo, { availability, closeAction: knownCloseAction(remote) })
  }

  private rememberAvailability(repo: WorldRepo, known: KnownServerState): void {
    const key = serverStateKey(repo)
    const previous = this.knownServers.get(key)
    if (previous?.availability === known.availability && previous.closeAction === known.closeAction) return

    this.knownServers.set(key, known)
    void this.deps.availability.save(repo, known).catch((error: unknown) => {
      console.warn('Último estado do servidor não salvo', error)
    })
  }

  private publishSync(status: SyncStatus): void {
    const repo = this.sessionRepo
    const key = repo && serverStateKey(repo)
    const previous = key ? this.syncViews.get(key) : undefined
    if (key && status.phase !== 'checking' && status.phase !== 'downloading' && status.phase !== 'uploading') {
      this.syncViews.set(key, status)
    }
    const view = status.phase === 'checking' && previous ? { ...previous, isRefreshing: true } : status
    this.deps.publishSyncStatus({ ...view, repo })
  }
}
