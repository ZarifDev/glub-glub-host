import type { StorageAccount, Group, HostingMode, HostLock, KnownServerState, LocalProfile, SessionStatus, SyncStatus, WorldRepo } from '../../shared/contract'
import { CHECKING_SYNC_STATUS, IDLE_SESSION_STATUS, LOOKING_SESSION_STATUS } from '../../shared/initial-states'
import { isActivePhase } from '../../shared/session-phases'
import { accountOf } from '../../shared/storage-account'
import { findActiveGroup, isSameRepo, repoKey } from '../../shared/world-repo'
import { isDriveCredentials, type StorageCredentials } from '../group-storage/open-group-storage'
import type { PlaySession } from './play-session'
import type { RemoteHostView } from './remote-host-watch'
import type { ServerAvailabilityStore } from './server-availability'

const NO_GROUP_MESSAGE = 'Entre em um servidor antes de jogar'
export const SESSION_ACTIVE_MESSAGE = 'Pare o servidor antes'

export interface Membership {
  profile: LocalProfile
  group: Group
  account: StorageAccount
  credentials: StorageCredentials
}

export interface SessionPublishers {
  publishStatus(status: SessionStatus): void
  publishSyncStatus(status: SyncStatus): void
}

export type RemoteActivityObservation = RemoteHostView | 'unavailable'

export interface SessionControllerDeps extends SessionPublishers {
  availability: Pick<ServerAvailabilityStore, 'read' | 'save'>
  createSession(membership: Membership, publishers: SessionPublishers): PlaySession
}

export function membershipOf(profile: LocalProfile, credentials: StorageCredentials | undefined): Membership | undefined {
  const group = findActiveGroup(profile)
  const account = accountOf(profile, group)
  if (!group || !account || !credentials) return undefined
  return { profile, group, account, credentials }
}

const membershipKey = ({ profile, group, account, credentials }: Membership): string =>
  [group.owner, group.name, account.login, profile.playerName, isDriveCredentials(credentials) ? credentials.sessionId : credentials.token].join('\n')

const THROUGH_APP_PREFIX = 'localhost'

function lookingStatusFields(known?: KnownServerState): Pick<SessionStatus, 'isLookingForHost' | 'lastKnownAvailability' | 'lastKnownCloseAction'> {
  return { isLookingForHost: true, lastKnownAvailability: known?.availability, lastKnownCloseAction: known?.closeAction }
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
  private readonly sessionViews = new Map<string, SessionStatus>()
  private readonly remoteObservations = new Map<string, symbol>()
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

  /** Copies of the group's pack ready to play on this PC. */
  get gameDirs(): string[] {
    return this.session?.gameDirs ?? []
  }

  get isCarryingGame(): boolean {
    return this.session?.isCarryingGame ?? false
  }

  observeRemoteActivity(repo: WorldRepo): (view?: RemoteActivityObservation) => void {
    if (this.sessionRepo && isSameRepo(this.sessionRepo, repo)) return () => undefined
    const key = repoKey(repo)
    const observation = Symbol()
    this.remoteObservations.set(key, observation)
    return (view) => {
      if (this.remoteObservations.get(key) !== observation) return
      this.remoteObservations.delete(key)
      this.rememberRemoteActivity(repo, key, view)
    }
  }

  private rememberRemoteActivity(repo: WorldRepo, key: string, view?: RemoteActivityObservation): void {
    const previous = this.sessionViews.get(key)
    if ((!view || view === 'unavailable') && previous?.phase === 'error') return
    const status: SessionStatus = view === 'unavailable' ? {
      ...IDLE_SESSION_STATUS,
      ...lookingStatusFields(this.knownServers.get(key)),
      repo,
      isLookingForHost: false,
      isHostStatusUnavailable: true,
      lastKnownAddress: previous?.lastKnownAddress
    } : view ? {
      ...IDLE_SESSION_STATUS,
      repo,
      phase: 'remote-host',
      host: view.lock,
      players: view.players,
      lastKnownAddress: view.lock.radminIp || undefined,
      lastKnownAvailability: 'open',
      isLookingForHost: true,
      isHostReachable: view.isReachable,
      isHostStarting: view.isStarting
    } : { ...LOOKING_SESSION_STATUS, repo, lastKnownAvailability: 'closed' }
    this.sessionViews.set(key, status)
    if (view !== 'unavailable' && (!view || (view.isReachable && !view.isStarting && view.lock.radminIp))) {
      this.rememberAvailability(repo, { availability: view ? 'open' : 'closed', closeAction: knownCloseAction(view?.lock) })
    }
    this.sendStatus(status)
  }

  /** Before a server is chosen, so its screen opens in the last state seen instead of an unknown one. */
  async restoreAvailability(repos: WorldRepo[]): Promise<void> {
    await Promise.all(repos.map(async ({ owner, name }) => {
      const repo = { owner, name }
      const key = repoKey(repo)
      if (this.knownServers.has(key)) return
      const saved = await this.deps.availability.read(repo).catch((error: unknown) => {
        console.warn('Último estado do servidor não lido', error)
        return undefined
      })
      if (!saved || this.knownServers.has(key)) return
      this.knownServers.set(key, saved)
      if (!this.sessionViews.has(key)) this.sendStatus({ ...LOOKING_SESSION_STATUS, ...lookingStatusFields(saved), repo })
    }))
  }

  attach(membership: Membership | undefined): void {
    if (this.isActive) return
    const key = membership && membershipKey(membership)
    if (key === this.sessionKey) return
    const previousRepo = this.sessionRepo
    if (previousRepo) {
      const previousKey = repoKey(previousRepo)
      const previous = this.sessionViews.get(previousKey)
      const known = this.knownServers.get(previousKey)
      if (previous) this.sendStatus({ ...previous, ...lookingStatusFields(known), hostAddress: undefined })
    }
    this.session?.close()
    this.session = undefined
    this.sessionKey = key
    const group = membership?.group
    const repo = group && { owner: group.owner, name: group.name }
    this.sessionRepo = repo
    const groupKey = repo && repoKey(repo)
    if (groupKey) this.remoteObservations.delete(groupKey)
    const known = groupKey ? this.knownServers.get(groupKey) : undefined
    this.publish(membership ? { ...LOOKING_SESSION_STATUS, ...lookingStatusFields(known) } : IDLE_SESSION_STATUS)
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

  diagnosticSources(repo: WorldRepo) {
    return this.sessionOf(repo).diagnosticSources
  }

  diagnosticPid(repo: WorldRepo): number | undefined {
    return this.status.phase === 'hosting' ? this.sessionOf(repo).diagnosticPid : undefined
  }

  returnToGame(repo: WorldRepo): void {
    this.sessionOf(repo).returnToGame()
  }

  /** Only matters to a server open on this PC. */
  kickMember(repo: WorldRepo, login: string): void {
    if (this.sessionRepo && isSameRepo(this.sessionRepo, repo)) this.session?.kick(login)
  }

  refreshCommandAccess(repo: WorldRepo): void {
    if (this.sessionRepo && isSameRepo(this.sessionRepo, repo)) this.session?.refreshCommandAccess()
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
    const wasLooking = this.status.isLookingForHost
    this.status = status
    const repo = this.sessionRepo
    const key = repo && repoKey(repo)
    if (!repo || !key) {
      this.sendStatus(status)
      return
    }
    const previous = this.sessionViews.get(key)
    const known = this.knownServers.get(key)
    if (status.isLookingForHost) {
      this.sendStatus({ ...status, ...previous, ...lookingStatusFields(known), hostAddress: undefined, repo })
      return
    }
    if (wasLooking && status.phase === 'idle' && previous?.phase === 'error') {
      this.sendStatus({ ...previous, repo, isLookingForHost: false })
      return
    }
    if (status.isHostStatusUnavailable) {
      const view = { ...status, ...lookingStatusFields(known), lastKnownAddress: previous?.lastKnownAddress, isLookingForHost: false, repo }
      this.sessionViews.set(key, view)
      this.sendStatus(view)
      return
    }

    const remote = status.phase === 'remote-host' ? status.host : undefined
    const view = { ...status, repo, lastKnownAddress: remote?.radminIp || undefined }
    this.sessionViews.set(key, view)
    this.sendStatus(view)
    const isOpen = status.phase === 'hosting' || Boolean(remote?.radminIp && status.hostAddress && status.isHostReachable !== false)
    const availability = isOpen ? 'open' : status.phase === 'idle' ? 'closed' : undefined
    if (!availability) return

    this.rememberAvailability(repo, { availability, closeAction: knownCloseAction(remote) })
  }

  private sendStatus(status: SessionStatus): void {
    const { host } = status
    this.deps.publishStatus(host?.tunnel ? { ...status, host: { ...host, tunnel: undefined } } : status)
  }

  private rememberAvailability(repo: WorldRepo, known: KnownServerState): void {
    const key = repoKey(repo)
    const previous = this.knownServers.get(key)
    if (previous?.availability === known.availability && previous.closeAction === known.closeAction) return

    this.knownServers.set(key, known)
    void this.deps.availability.save(repo, known).catch((error: unknown) => {
      console.warn('Último estado do servidor não salvo', error)
    })
  }

  private publishSync(status: SyncStatus): void {
    const repo = this.sessionRepo
    const key = repo && repoKey(repo)
    const previous = key ? this.syncViews.get(key) : undefined
    if (key && status.phase !== 'checking' && status.phase !== 'downloading' && status.phase !== 'uploading') {
      this.syncViews.set(key, status)
    }
    const view = status.phase === 'checking' && previous ? { ...previous, isRefreshing: true } : status
    this.deps.publishSyncStatus({ ...view, repo })
  }
}
