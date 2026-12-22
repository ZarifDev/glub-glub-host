import type { GroupMember, PendingInvite, WorldRepo } from '../../shared/contract'

export type MemberSummary = Omit<GroupMember, 'isOnline' | 'playerName' | 'isOperator'>

export interface GroupSummary extends WorldRepo {
  isPrivate: boolean
  isAdmin: boolean
  canPush: boolean
}

/** Who can reach one group, and under which name. */
export interface GroupAccess {
  /** Undefined when this account cannot see the group. */
  describe(): Promise<GroupSummary | undefined>
  /** Undefined until the owner lets this account write; accepts a pending invitation on the way. */
  claim(): Promise<GroupSummary | undefined>
  rename(name: string): Promise<WorldRepo>
  listMembers(): Promise<MemberSummary[]>
  addMember(login: string): Promise<void>
  removeMember(login: string): Promise<void>
  /** Only where adding someone waits for them to accept. */
  listInvites(): Promise<PendingInvite[]>
  reinvite(login: string): Promise<void>
}
