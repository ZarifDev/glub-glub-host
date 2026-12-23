import type { CommandAccess } from '../../../../shared/command-access'
import type { GroupMember, WorldRepo } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { membersKey } from '../../hooks/cache-keys'
import { saveCached, updateCached } from '../../hooks/loaded-cache'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useSessionStatus } from '../../hooks/use-session-status'
import { isInGame } from './member-presence'

export interface MemberAccess {
  group: WorldRepo
  selfLogin: string
  isOwner: boolean
  isRemoveBlocked: boolean
  onChanged: () => void
}

/** What can be done with a member, the same from their page and from the menu of their row. */
export function useMemberActions(member: GroupMember, { group, selfLogin, isOwner, isRemoveBlocked, onChanged }: MemberAccess) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const saving = useAsyncAction()
  const { phase, loginsInGame } = useSessionStatus(group)
  const drop = () => {
    updateCached<GroupMember[]>(membersKey(group), (members) => members.filter(({ login }) => login !== member.login))
    onChanged()
  }

  const save = (change: Partial<GroupMember>, send: () => Promise<void>) =>
    void saving.run(() =>
      saveCached<GroupMember[]>(membersKey(group), (members) => members.map((known) => (known.login === member.login ? { ...known, ...change } : known)), send)
    )

  return {
    isBusy,
    errorMessage: errorMessage ?? saving.errorMessage,
    canManage: isOwner && !member.isOwner,
    canRemove: !isRemoveBlocked && !isBusy && !saving.isBusy,
    /** Only the PC that hosts can take someone out of the game. */
    canKick: phase === 'hosting' && member.login.toLowerCase() !== selfLogin.toLowerCase() && isInGame(member, loginsInGame),
    removalWarning: `${member.login} perde o acesso ao servidor. Remova também no Radmin.`,
    setOperator: (isOperator: boolean) => save({ isOperator }, () => hostApi.setOperator(group, member.login, isOperator)),
    setCommandAccess: (commandAccess: CommandAccess) => save({ commandAccess }, () => hostApi.setCommandAccess(group, member.login, commandAccess)),
    kick: () => void run(() => hostApi.kickMember(group, member.login)),
    /** Answers with what takes the member off the list once they are removed. */
    remove: async () => ((await run(() => hostApi.removeMember(group, member.login))) ? drop : undefined)
  }
}
