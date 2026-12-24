import type { WorldRepo } from '../../shared/contract'
import { isOwnedBy, isSameRepo } from '../../shared/world-repo'
import { GitHubClient, hasStatus, type GitHubCredentials } from '../github/client'
import type { MemberSummary } from '../group-storage/group-access'
import { HttpStatus } from '../github/http-status'
import { fetchRepoSummary, type RepoSummary } from '../github/repo-summary'
import { GROUP_REPO_DESCRIPTION } from '../github/world-repos'

const MEMBER_PERMISSION = 'push'
const INVITATIONS_PER_PAGE = 100
const COLLABORATORS_PER_PAGE = 100
const OWNER_ONLY_MESSAGE = 'Só o dono do servidor pode aceitar'

interface RepositoryInvitation {
  id: number
  expired?: boolean
  repository: { name: string; description?: string | null; owner: { login: string } }
}

interface Collaborator {
  login: string
}

export async function listMembers(repo: WorldRepo, credentials: GitHubCredentials): Promise<MemberSummary[]> {
  const client = GitHubClient.forRepo(repo, credentials)
  const members: MemberSummary[] = []
  for (let page = 1; ; page++) {
    const batch = await client.requestJson<Collaborator[]>('GET', `/collaborators?per_page=${COLLABORATORS_PER_PAGE}&page=${page}`)
    for (const { login } of batch) members.push({ login, isOwner: isOwnedBy(repo, login) })
    if (batch.length < COLLABORATORS_PER_PAGE) return members
  }
}

export async function addMember(repo: WorldRepo, credentials: GitHubCredentials, login: string): Promise<void> {
  try {
    await GitHubClient.forRepo(repo, credentials).requestJson('PUT', `/collaborators/${encodeURIComponent(login)}`, {
      body: { permission: MEMBER_PERMISSION }
    })
  } catch (error) {
    if (hasStatus(error, HttpStatus.forbidden)) throw new Error(OWNER_ONLY_MESSAGE, { cause: error })
    throw error
  }
}

/** Who was let in and still has to accept. */
export async function listInvited(repo: WorldRepo, credentials: GitHubCredentials): Promise<string[]> {
  const invitations = await GitHubClient.forRepo(repo, credentials).requestJson<{ expired?: boolean; invitee: { login: string } | null }[]>(
    'GET',
    `/invitations?per_page=${INVITATIONS_PER_PAGE}`
  )
  return invitations.flatMap(({ expired, invitee }) => (invitee && !expired ? [invitee.login] : []))
}

const readInvitations = (account: GitHubClient): Promise<RepositoryInvitation[]> =>
  account.requestJson('GET', `/user/repository_invitations?per_page=${INVITATIONS_PER_PAGE}`)

const invitedRepo = ({ repository }: RepositoryInvitation): WorldRepo => ({ owner: repository.owner.login, name: repository.name })

/** Only to groups: the account may also be invited to work on code. */
export async function listInvitations(credentials: GitHubCredentials): Promise<WorldRepo[]> {
  const invitations = await readInvitations(new GitHubClient(credentials))
  return invitations.filter(({ expired, repository }) => !expired && repository.description === GROUP_REPO_DESCRIPTION).map(invitedRepo)
}

/** False when there is no invitation to answer. */
async function answerInvitation(repo: WorldRepo, credentials: GitHubCredentials, method: 'PATCH' | 'DELETE'): Promise<boolean> {
  const account = new GitHubClient(credentials)
  const invitation = (await readInvitations(account)).find((pending) => isSameRepo(repo, invitedRepo(pending)))
  if (!invitation) return false
  await account.requestJson(method, `/user/repository_invitations/${invitation.id}`)
  return true
}

export async function declineInvitation(repo: WorldRepo, credentials: GitHubCredentials): Promise<void> {
  await answerInvitation(repo, credentials, 'DELETE')
}

/** Undefined until the owner adds the account with push access; accepts the owner's invitation on the way. */
export async function claimAccess(repo: WorldRepo, credentials: GitHubCredentials): Promise<RepoSummary | undefined> {
  const client = GitHubClient.forRepo(repo, credentials)
  const summary = (await fetchRepoSummary(client)) ?? ((await answerInvitation(repo, credentials, 'PATCH')) ? await fetchRepoSummary(client) : undefined)
  return summary?.canPush ? summary : undefined
}

export async function removeMember(repo: WorldRepo, credentials: GitHubCredentials, login: string): Promise<void> {
  await GitHubClient.forRepo(repo, credentials).requestJson('DELETE', `/collaborators/${encodeURIComponent(login)}`)
}
