import type { GroupMember, WorldRepo } from '../../shared/contract'

export type MemberSummary = Omit<GroupMember, 'isOnline' | 'playerName' | 'isOperator' | 'commandAccess'>

export interface GroupSummary extends WorldRepo {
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
  /** With an e-mail when they did not ask to come. */
  addMember(login: string, isInvitation?: boolean): Promise<void>
  /** Logins let in that still have to accept. */
  listInvited(): Promise<string[]>
  removeMember(login: string): Promise<void>
  /** False when this sign-in may not delete. A group already gone counts as deleted. */
  deleteGroup(): Promise<boolean>
}
