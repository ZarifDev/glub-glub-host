import type { GroupMember } from '../../../../shared/contract'
import { Avatar } from '../avatar/Avatar'
import './server-avatars.css'

// What fits across a server card at the sidebar's fixed width.
const MAX_VISIBLE_AVATARS = 12

interface ServerAvatarsProps {
  members: GroupMember[]
  loginsInGame: string[]
}

export function ServerAvatars({ members, loginsInGame }: ServerAvatarsProps) {
  const inGameLogins = new Set(loginsInGame.map((login) => login.toLowerCase()))
  const isInGame = ({ login }: GroupMember): boolean => inGameLogins.has(login.toLowerCase())
  // Whoever is playing comes first, then whoever has the app open, so the hidden ones are those away.
  const presenceOf = (member: GroupMember): number => Number(isInGame(member)) * 2 + Number(member.isOnline)
  const ordered = [...members].sort((first, second) => presenceOf(second) - presenceOf(first))
  const visible = ordered.length > MAX_VISIBLE_AVATARS ? ordered.slice(0, MAX_VISIBLE_AVATARS - 1) : ordered
  const hiddenCount = members.length - visible.length
  return (
    <span className="server-avatars motion-reveal">
      {visible.map((member, index) => (
        <span key={member.login} className="server-avatar" style={{ zIndex: visible.length - index }} data-in-game={isInGame(member) || undefined}>
          <Avatar login={member.login} nick={member.playerName} photo={member.photo} isGitHubPhoto={member.isGitHubPhoto} size="compact" />
        </span>
      ))}
      {hiddenCount > 0 && <span className="server-avatar server-avatar-overflow">+{hiddenCount}</span>}
    </span>
  )
}
