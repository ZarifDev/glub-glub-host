import type { GroupMember } from '../../../../shared/contract'
import { Avatar } from '../avatar/Avatar'
import './server-avatars.css'

const MAX_VISIBLE_AVATARS = 4

interface ServerAvatarsProps {
  members: GroupMember[]
  loginsInGame: string[]
}

export function ServerAvatars({ members, loginsInGame }: ServerAvatarsProps) {
  const inGameLogins = new Set(loginsInGame.map((login) => login.toLowerCase()))
  const isInGame = ({ login }: GroupMember): boolean => inGameLogins.has(login.toLowerCase())
  const visible = members.length > MAX_VISIBLE_AVATARS ? members.slice(0, MAX_VISIBLE_AVATARS - 1) : members
  const hiddenCount = members.length - visible.length
  return (
    <span className="server-avatars">
      {visible.map((member, index) => (
        <span key={member.login} className="server-avatar" style={{ zIndex: visible.length - index }} data-in-game={isInGame(member) || undefined}>
          <Avatar login={member.login} nick={member.playerName} photo={member.photo} isGitHubPhoto={member.isGitHubPhoto} size="compact" />
        </span>
      ))}
      {hiddenCount > 0 && <span className="server-avatar server-avatar-overflow">+{hiddenCount}</span>}
    </span>
  )
}
