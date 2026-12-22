import type { Group, JoinRequest, JoinState, JoinWaitReason, StoredRepo, WorldRepo } from '../../shared/contract'
import { isSameRepo } from '../../shared/world-repo'
import { openGroupAccess, openGroupStorage, type StorageCredentials } from '../group-storage/open-group-storage'
import { readGroupSettings } from './group-settings'

const JOIN_POLL_INTERVAL_MS = 5_000
// Radmin may still be starting, or busy, the first time; a minute later it often works.
const POLLS_BETWEEN_NETWORK_TRIES = 12
const MAX_NETWORK_TRIES = 3

export interface JoinFlowDeps {
  credentials: StorageCredentials
  request: JoinRequest
  sendJoinRequest(repo: WorldRepo, request: JoinRequest): void
  stopJoinRequest(): void
  isOwnerOnline(repo: WorldRepo): boolean
  isBeaconListening(): boolean
  /** False or a throw when this PC could not be put in the group's Radmin network. */
  joinNetwork(group: Group): Promise<boolean>
  publishJoinState(state: JoinState): void
  onJoined(group: Group): Promise<void>
}

interface JoinRun {
  repo: StoredRepo
  /** From an invite code; the repository's own settings win once readable. */
  inviteGroup?: Group
  timer: NodeJS.Timeout
  isChecking: boolean
  hasStorageFailed: boolean
  isOutsideNetwork: boolean
  networkTries: number
  polls: number
}

const invitedNetwork = (group: Group | undefined): JoinState['network'] =>
  group?.radminNetwork ? { name: group.radminNetwork, password: group.radminPassword } : undefined

/** Waits for as long as it takes the owner to add the account; there is no give-up timer. */
export class JoinFlow {
  private run?: JoinRun

  constructor(private readonly deps: JoinFlowDeps) {}

  get isWaiting(): boolean {
    return this.run !== undefined
  }

  start(repo: StoredRepo, inviteGroup?: Group): void {
    this.stopRun()
    const run: JoinRun = { repo, inviteGroup, isChecking: false, hasStorageFailed: false, isOutsideNetwork: false, networkTries: 0, polls: 0, timer: setInterval(() => void this.poll(run), JOIN_POLL_INTERVAL_MS) }
    this.run = run
    this.publishWaiting(run)
    this.deps.sendJoinRequest(repo, this.deps.request)
    // The request reaches the owner over this network, so an invite code joins it before there is any access.
    if (inviteGroup) void this.enterNetwork(run, inviteGroup)
    void this.poll(run)
  }

  markDeclined(repo: WorldRepo): void {
    if (!this.run || !isSameRepo(this.run.repo, repo)) return
    this.stopRun()
    this.deps.publishJoinState({ phase: 'declined', repo })
  }

  cancel(): void {
    this.stopRun()
    this.deps.publishJoinState({ phase: 'idle' })
  }

  private async poll(run: JoinRun): Promise<void> {
    if (this.run !== run || run.isChecking) return
    run.isChecking = true
    run.polls++
    const isDue = run.isOutsideNetwork && run.networkTries < MAX_NETWORK_TRIES && run.polls % POLLS_BETWEEN_NETWORK_TRIES === 0
    if (isDue && run.inviteGroup) void this.enterNetwork(run, run.inviteGroup)
    try {
      this.publishWaiting(run)
      const group = await this.findJoinedGroup(run)
      run.hasStorageFailed = false
      if (group && this.run === run) await this.join(run, group)
    } catch (error) {
      // Network or storage hiccups only cost one tick; the request stays open.
      console.warn('Pedido de entrada: nova tentativa', error)
      run.hasStorageFailed = true
    } finally {
      run.isChecking = false
    }
  }

  private async enterNetwork(run: JoinRun, group: Group): Promise<void> {
    run.networkTries++
    try {
      run.isOutsideNetwork = !(await this.deps.joinNetwork(group))
    } catch (error) {
      console.warn('Rede do convite recusada', error)
      run.isOutsideNetwork = true
    }
  }

  private async findJoinedGroup(run: JoinRun): Promise<Group | undefined> {
    const summary = await openGroupAccess(run.repo, this.deps.credentials).claim()
    if (!summary) return undefined
    const repo = { ...run.repo, owner: summary.owner, name: summary.name }
    const settings = await readGroupSettings(openGroupStorage(repo, this.deps.credentials))
    const network = settings ?? run.inviteGroup
    if (!network) return undefined
    return { ...repo, radminNetwork: network.radminNetwork, radminPassword: network.radminPassword }
  }

  private async join(run: JoinRun, group: Group): Promise<void> {
    await this.deps.onJoined(group)
    this.stopRun()
    // The repository may name a newer network than the code did.
    void this.enterNetwork(run, group)
    this.deps.publishJoinState({ phase: 'accepted', repo: run.repo })
  }

  private publishWaiting(run: JoinRun): void {
    this.deps.publishJoinState({ phase: 'waiting', repo: run.repo, waitReason: this.findWaitReason(run), network: invitedNetwork(run.inviteGroup) })
  }

  private findWaitReason(run: JoinRun): JoinWaitReason | undefined {
    if (run.hasStorageFailed) return 'storage-unreachable'
    if (!this.deps.isBeaconListening()) return 'radmin-unavailable'
    if (this.deps.isOwnerOnline(run.repo)) return undefined
    return run.isOutsideNetwork ? 'radmin-not-joined' : 'owner-offline'
  }

  private stopRun(): void {
    if (!this.run) return
    clearInterval(this.run.timer)
    this.run = undefined
    this.deps.stopJoinRequest()
  }
}
