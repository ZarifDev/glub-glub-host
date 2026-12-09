import type { Group, JoinRequest, JoinState, WorldRepo } from '../../shared/contract'
import { isSameRepo } from '../../shared/world-repo'
import { GitHubClient, type GitHubCredentials } from '../github/client'
import { claimAccess } from './collaborators'
import { readGroupSettings } from './group-settings'

const JOIN_POLL_INTERVAL_MS = 5_000

export interface JoinFlowDeps {
  credentials: GitHubCredentials
  request: JoinRequest
  sendJoinRequest(repo: WorldRepo, request: JoinRequest): void
  stopJoinRequest(): void
  publishJoinState(state: JoinState): void
  onJoined(group: Group): Promise<void>
}

interface JoinRun {
  repo: WorldRepo
  /** From an invite code; the repository's own settings win once readable. */
  inviteGroup?: Group
  timer: NodeJS.Timeout
  isChecking: boolean
  hasGitHubFailed: boolean
}

/** Waits for as long as it takes the owner to add the account; there is no give-up timer. */
export class JoinFlow {
  private run?: JoinRun

  constructor(private readonly deps: JoinFlowDeps) {}

  start(repo: WorldRepo, inviteGroup?: Group): void {
    this.stopRun()
    const run: JoinRun = { repo, inviteGroup, isChecking: false, hasGitHubFailed: false, timer: setInterval(() => void this.poll(run), JOIN_POLL_INTERVAL_MS) }
    this.run = run
    this.publishWaiting(run)
    this.deps.sendJoinRequest(repo, this.deps.request)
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
    try {
      this.publishWaiting(run)
      const group = await this.findJoinedGroup(run)
      run.hasGitHubFailed = false
      if (group && this.run === run) await this.join(run, group)
    } catch (error) {
      // Network or GitHub hiccups only cost one tick; the request stays open.
      console.warn('Pedido de entrada: nova tentativa', error)
      run.hasGitHubFailed = true
    } finally {
      run.isChecking = false
    }
  }

  private async findJoinedGroup(run: JoinRun): Promise<Group | undefined> {
    const summary = await claimAccess(run.repo, this.deps.credentials)
    if (!summary) return undefined
    const repo = { owner: summary.owner, name: summary.name }
    const settings = await readGroupSettings(GitHubClient.forRepo(repo, this.deps.credentials))
    const source = settings ?? run.inviteGroup
    if (!source) return undefined
    return { ...repo, radminNetwork: source.radminNetwork, radminPassword: source.radminPassword, network: settings?.network }
  }

  private async join(run: JoinRun, group: Group): Promise<void> {
    await this.deps.onJoined(group)
    this.stopRun()
    this.deps.publishJoinState({ phase: 'accepted', repo: run.repo })
  }

  private publishWaiting(run: JoinRun): void {
    // The owner may not hear the request (it only travels over Radmin), so they add the login in the app.
    const waitReason = run.hasGitHubFailed ? 'github-unreachable' : undefined
    this.deps.publishJoinState({ phase: 'waiting', repo: run.repo, waitReason })
  }

  private stopRun(): void {
    if (!this.run) return
    clearInterval(this.run.timer)
    this.run = undefined
    this.deps.stopJoinRequest()
  }
}
