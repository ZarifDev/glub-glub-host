import type { GroupInvite, JoinState } from '../../shared/contract'
import { GitHubClient, GitHubError, isSameRepo, isUnauthorized } from '../github/github-client'
import { fetchRepoSummary, type RepoSummary } from '../github/repo-summary'
import { assertUsableGroupRepo } from './create-group'

const HTTP_FORBIDDEN = 403
const JOIN_POLL_INTERVAL_MS = 5_000
const JOIN_GIVE_UP_MS = 10 * 60_000
const INVITATIONS_PER_PAGE = 100

interface RepositoryInvitation {
  id: number
  repository: { name: string; owner: { login: string } }
}

const describeError = (error: unknown): string => (error instanceof Error ? error.message : String(error))

export async function addMember(invite: GroupInvite, token: string, login: string): Promise<void> {
  try {
    await GitHubClient.forRepo(invite, token).requestJson('PUT', `/collaborators/${encodeURIComponent(login)}`, {
      permission: 'push'
    })
  } catch (error) {
    if (error instanceof GitHubError && error.status === HTTP_FORBIDDEN) {
      throw new Error('Só o dono do grupo pode aceitar', { cause: error })
    }
    throw error
  }
}

async function acceptPendingInvitation(invite: GroupInvite, token: string): Promise<boolean> {
  const account = new GitHubClient(token)
  const invitations = await account.requestJson<RepositoryInvitation[]>(
    'GET',
    `/user/repository_invitations?per_page=${INVITATIONS_PER_PAGE}`
  )
  const invitation = invitations.find(({ repository }) =>
    isSameRepo(invite, { owner: repository.owner.login, repo: repository.name })
  )
  if (!invitation) return false
  await account.requestJson('PATCH', `/user/repository_invitations/${invitation.id}`)
  return true
}

/** Undefined until the owner adds the account; accepts the owner's collaborator invitation on the way. */
async function claimAccess(invite: GroupInvite, token: string): Promise<RepoSummary | undefined> {
  const client = GitHubClient.forRepo(invite, token)
  const summary = await fetchRepoSummary(client)
  if (summary) return summary
  return (await acceptPendingInvitation(invite, token)) ? fetchRepoSummary(client) : undefined
}

export interface JoinFlowDeps {
  token: string
  login: string
  playerName: string
  sendJoinRequest(invite: GroupInvite): void
  stopJoinRequest(): void
  publishJoinState(state: JoinState): void
  onJoined(invite: GroupInvite): Promise<void>
}

interface JoinRun {
  invite: GroupInvite
  startedAt: number
  timer: NodeJS.Timeout
  isChecking: boolean
}

export class JoinFlow {
  private run?: JoinRun

  constructor(private readonly deps: JoinFlowDeps) {}

  start(invite: GroupInvite): void {
    this.stopRun()
    const run: JoinRun = {
      invite,
      startedAt: Date.now(),
      timer: setInterval(() => void this.poll(run), JOIN_POLL_INTERVAL_MS),
      isChecking: false
    }
    this.run = run
    this.publish('waiting', invite)
    this.deps.sendJoinRequest(invite)
    void this.poll(run)
  }

  markDeclined(invite: GroupInvite): void {
    if (!this.run || !isSameRepo(this.run.invite, invite)) return
    this.stopRun()
    this.publish('declined', invite, 'O dono recusou o pedido')
  }

  cancel(): void {
    this.stopRun()
    this.deps.publishJoinState({ phase: 'idle' })
  }

  private async poll(run: JoinRun): Promise<void> {
    if (this.run !== run || run.isChecking) return
    if (Date.now() - run.startedAt > JOIN_GIVE_UP_MS) return this.fail(run, 'O dono não respondeu. Tente de novo.')
    run.isChecking = true
    let summary: RepoSummary | undefined
    try {
      summary = await claimAccess(run.invite, this.deps.token)
    } catch (error) {
      if (isUnauthorized(error)) return this.fail(run, describeError(error))
      // Network or GitHub hiccups only cost one tick; the request stays open.
      console.warn('Pedido de entrada: nova tentativa', error)
      return
    } finally {
      run.isChecking = false
    }
    if (summary) await this.join(run, summary)
  }

  private async join(run: JoinRun, summary: RepoSummary): Promise<void> {
    if (this.run !== run) return
    try {
      assertUsableGroupRepo(summary)
      this.stopRun()
      await this.deps.onJoined(run.invite)
      this.publish('accepted', run.invite)
    } catch (error) {
      this.stopRun()
      this.publish('error', run.invite, describeError(error))
    }
  }

  private fail(run: JoinRun, message: string): void {
    if (this.run !== run) return
    this.stopRun()
    this.publish('error', run.invite, message)
  }

  private stopRun(): void {
    if (!this.run) return
    clearInterval(this.run.timer)
    this.run = undefined
    this.deps.stopJoinRequest()
  }

  private publish(phase: JoinState['phase'], invite: GroupInvite, message?: string): void {
    this.deps.publishJoinState({ phase, group: { owner: invite.owner, name: invite.repo }, message })
  }
}
