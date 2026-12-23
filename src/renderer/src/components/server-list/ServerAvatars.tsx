import type { GroupMember } from '../../../../shared/contract'
import type { MenuPosition } from '../context-menu/ContextMenu'
import { Avatar } from '../avatar/Avatar'
import { ServerAvatar } from './ServerAvatar'
import './server-avatars.css'

// What fits across a server card at the sidebar's fixed width.
const MAX_VISIBLE_AVATARS = 12

const nickOf = ({ playerName, login }: GroupMember): string => playerName || login

interface ServerAvatarsProps {
  members: GroupMember[]
  loginsInGame: string[]
  /** Without a login, the list of everyone. */
  onOpenMember: (login?: string) => void
  onMemberMenu: (member: GroupMember, position: MenuPosition) => void
}

export function ServerAvatars({ members, loginsInGame, onOpenMember, onMemberMenu }: ServerAvatarsProps) {
  const inGameLogins = new Set(loginsInGame.map((login) => login.toLowerCase()))
  const isInGame = ({ login }: GroupMember): boolean => inGameLogins.has(login.toLowerCase())
  // Whoever is playing comes first, then whoever has the app open, so the hidden ones are those away.
  const presenceOf = (member: GroupMember): number => Number(isInGame(member)) * 2 + Number(member.isOnline)
  const ordered = [...members].sort((first, second) => presenceOf(second) - presenceOf(first))
  const visible = ordered.length > MAX_VISIBLE_AVATARS ? ordered.slice(0, MAX_VISIBLE_AVATARS - 1) : ordered
  const hidden = ordered.slice(visible.length)
  return (
    <span className="server-avatars motion-reveal">
      {visible.map((member, index) => (
        <ServerAvatar key={member.login} nicks={[nickOf(member)]} layer={visible.length - index} isInGame={isInGame(member)} onOpen={() => onOpenMember(member.login)} onMenu={(position) => onMemberMenu(member, position)}>
          <Avatar login={member.login} nick={member.playerName} photo={member.photo} isGitHubPhoto={member.isGitHubPhoto} size="compact" />
        </ServerAvatar>
      ))}
      {hidden.length > 0 && (
        <ServerAvatar nicks={hidden.map(nickOf)} layer={0} onOpen={() => onOpenMember()}>
          <span className="server-avatar-overflow">+{hidden.length}</span>
        </ServerAvatar>
      )}
    </span>
  )
}
