import type { GroupMember } from '../../../../shared/contract'
import { Avatar } from '../avatar/Avatar'
import './server-avatars.css'

const MAX_VISIBLE_AVATARS = 4

interface ServerAvatarsProps {
  members: GroupMember[]
  playersInGame: string[]
}

export function ServerAvatars({ members, playersInGame }: ServerAvatarsProps) {
  const inGameNames = new Set(playersInGame.map((name) => name.toLowerCase()))
  const isInGame = ({ login, playerName }: GroupMember): boolean =>
    [login, playerName].some((name) => name !== undefined && inGameNames.has(name.toLowerCase()))
  const visible = members.length > MAX_VISIBLE_AVATARS ? members.slice(0, MAX_VISIBLE_AVATARS - 1) : members
  const hiddenCount = members.length - visible.length
  return (
    <span className="server-avatars">
      {visible.map((member) => (
        <span key={member.login} className="server-avatar" data-in-game={isInGame(member) || undefined}>
          <Avatar login={member.login} isCompact />
        </span>
      ))}
      {hiddenCount > 0 && <span className="server-avatar server-avatar-overflow">+{hiddenCount}</span>}
    </span>
  )
}
