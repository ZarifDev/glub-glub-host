import './avatar.css'

const AVATAR_REQUEST_SIZE = 64

interface AvatarProps {
  login: string
  isCompact?: boolean
}

export function Avatar({ login, isCompact }: AvatarProps) {
  return (
    <img
      className="avatar"
      data-compact={isCompact || undefined}
      src={`https://github.com/${login}.png?size=${AVATAR_REQUEST_SIZE}`}
      alt=""
    />
  )
}
