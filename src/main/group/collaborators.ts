import type { GroupMember, MemberPermission, PendingInvite, WorldRepo } from '../../shared/contract'
import { isOwnedBy, isSameRepo } from '../../shared/world-repo'
import { GitHubClient, hasStatus, type GitHubCredentials } from '../github/client'
import { HttpStatus } from '../github/http-status'
import { fetchRepoSummary, type RepoSummary } from '../github/repo-summary'

const MEMBER_PERMISSION: MemberPermission = 'push'
const INVITATIONS_PER_PAGE = 100
const COLLABORATORS_PER_PAGE = 100
const OWNER_ONLY_MESSAGE = 'Só o dono do grupo pode aceitar'
const NO_INVITE_MESSAGE = 'Convite não encontrado'

interface RepositoryInvitation {
  id: number
  repository: { name: string; owner: { login: string } }
}

interface Collaborator {
  login: string
  permissions?: { admin?: boolean }
}

interface SentInvitation {
  id: number
  invitee: { login: string } | null
  created_at: string
  expired?: boolean
}

export type MemberSummary = Omit<GroupMember, 'isOnline' | 'playerName'>

export async function listMembers(repo: WorldRepo, credentials: GitHubCredentials): Promise<MemberSummary[]> {
  const client = GitHubClient.forRepo(repo, credentials)
  const members: MemberSummary[] = []
  for (let page = 1; ; page++) {
    const batch = await client.requestJson<Collaborator[]>('GET', `/collaborators?per_page=${COLLABORATORS_PER_PAGE}&page=${page}`)
    for (const { login, permissions } of batch) {
      members.push({ login, isOwner: isOwnedBy(repo, login), permission: permissions?.admin ? 'admin' : MEMBER_PERMISSION })
    }
    if (batch.length < COLLABORATORS_PER_PAGE) return members
  }
}

async function listSentInvitations(repo: WorldRepo, credentials: GitHubCredentials): Promise<SentInvitation[]> {
  const path = `/invitations?per_page=${INVITATIONS_PER_PAGE}`
  return GitHubClient.forRepo(repo, credentials).requestJson<SentInvitation[]>('GET', path)
}

export async function listInvites(repo: WorldRepo, credentials: GitHubCredentials): Promise<PendingInvite[]> {
  return (await listSentInvitations(repo, credentials)).flatMap(({ invitee, created_at, expired }) =>
    invitee ? [{ login: invitee.login, createdAt: created_at, isExpired: expired === true }] : []
  )
}

/** GitHub invitations expire, and adding someone already invited does nothing, so the old one goes first. */
export async function reinvite(repo: WorldRepo, credentials: GitHubCredentials, login: string): Promise<void> {
  const invitation = (await listSentInvitations(repo, credentials)).find(
    ({ invitee }) => invitee?.login.toLowerCase() === login.toLowerCase()
  )
  if (!invitation) throw new Error(NO_INVITE_MESSAGE)
  await GitHubClient.forRepo(repo, credentials).requestJson('DELETE', `/invitations/${invitation.id}`)
  await addMember(repo, credentials, login)
}

export async function addMember(
  repo: WorldRepo,
  credentials: GitHubCredentials,
  login: string,
  permission: MemberPermission = MEMBER_PERMISSION
): Promise<void> {
  try {
    await GitHubClient.forRepo(repo, credentials).requestJson('PUT', `/collaborators/${encodeURIComponent(login)}`, {
      body: { permission }
    })
  } catch (error) {
    if (hasStatus(error, HttpStatus.forbidden)) throw new Error(OWNER_ONLY_MESSAGE, { cause: error })
    throw error
  }
}

async function acceptPendingInvitation(repo: WorldRepo, credentials: GitHubCredentials): Promise<boolean> {
  const account = new GitHubClient(credentials)
  const invitations = await account.requestJson<RepositoryInvitation[]>(
    'GET',
    `/user/repository_invitations?per_page=${INVITATIONS_PER_PAGE}`
  )
  const invitation = invitations.find(({ repository }) =>
    isSameRepo(repo, { owner: repository.owner.login, name: repository.name })
  )
  if (!invitation) return false
  await account.requestJson('PATCH', `/user/repository_invitations/${invitation.id}`)
  return true
}

/** Undefined until the owner adds the account with push access; accepts the owner's invitation on the way. */
export async function claimAccess(repo: WorldRepo, credentials: GitHubCredentials): Promise<RepoSummary | undefined> {
  const client = GitHubClient.forRepo(repo, credentials)
  const summary = (await fetchRepoSummary(client)) ?? ((await acceptPendingInvitation(repo, credentials)) ? await fetchRepoSummary(client) : undefined)
  return summary?.canPush ? summary : undefined
}

export async function removeMember(repo: WorldRepo, credentials: GitHubCredentials, login: string): Promise<void> {
  await GitHubClient.forRepo(repo, credentials).requestJson('DELETE', `/collaborators/${encodeURIComponent(login)}`)
}
