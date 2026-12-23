import type { GroupMember } from '../../../../shared/contract'
import { Avatar } from '../../components/avatar/Avatar'

export function MemberPicture({ member, isPresent, size }: { member: GroupMember; isPresent: boolean; size: 'medium' | 'large' }) {
  return (
    <span className="member-picture" data-present={isPresent || undefined}>
      <Avatar login={member.login} nick={member.playerName} photo={member.photo} isGitHubPhoto={member.isGitHubPhoto} size={size} />
    </span>
  )
}
