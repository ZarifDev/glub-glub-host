import { useEffect, useState } from 'react'
import './avatar.css'

const AVATAR_REQUEST_SIZE = 64
// The game's own default player, for whoever has no picture and no GitHub.
const DEFAULT_NICK = 'MHF_Steve'

const skinUrl = (nick: string): string => `https://minotar.net/helm/${encodeURIComponent(nick)}/${AVATAR_REQUEST_SIZE}.png`

interface AvatarProps {
  login: string
  /** Minecraft nickname; its skin's head stands in when no picture was chosen. */
  nick?: string
  photo?: string
  isGitHubPhoto?: boolean
  size?: 'compact' | 'medium' | 'large'
}

export function Avatar({ login, nick, photo, isGitHubPhoto, size }: AvatarProps) {
  const [isSkinUnavailable, setIsSkinUnavailable] = useState(false)
  useEffect(() => setIsSkinUnavailable(false), [nick])

  const isGoogleAccount = login.includes('@')
  const skin = nick && (!isGitHubPhoto || isGoogleAccount) && !isSkinUnavailable ? skinUrl(nick) : undefined
  const fallback = isGoogleAccount ? skinUrl(DEFAULT_NICK) : `https://github.com/${login}.png?size=${AVATAR_REQUEST_SIZE}`
  return (
    <img
      className="avatar"
      data-size={size}
      src={photo ?? skin ?? fallback}
      alt=""
      // Otherwise React holds a screen change until the picture is downloaded.
      loading="lazy"
      onError={() => setIsSkinUnavailable(true)}
    />
  )
}
