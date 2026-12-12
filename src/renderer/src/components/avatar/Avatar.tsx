import { useEffect, useState } from 'react'
import './avatar.css'

const AVATAR_REQUEST_SIZE = 64

interface AvatarProps {
  login: string
  /** Minecraft nickname; its skin's head stands in when no picture was chosen. */
  nick?: string
  photo?: string
  isGitHubPhoto?: boolean
  size?: 'compact' | 'large'
}

export function Avatar({ login, nick, photo, isGitHubPhoto, size }: AvatarProps) {
  const [isSkinUnavailable, setIsSkinUnavailable] = useState(false)
  useEffect(() => setIsSkinUnavailable(false), [nick])

  const skin = nick && !isGitHubPhoto && !isSkinUnavailable ? `https://minotar.net/helm/${encodeURIComponent(nick)}/${AVATAR_REQUEST_SIZE}.png` : undefined
  const fallback = `https://github.com/${login}.png?size=${AVATAR_REQUEST_SIZE}`
  return (
    <img
      className="avatar"
      data-size={size}
      src={photo ?? skin ?? fallback}
      alt=""
      onError={() => setIsSkinUnavailable(true)}
    />
  )
}
