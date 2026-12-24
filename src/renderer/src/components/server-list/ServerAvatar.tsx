import { useRef, type CSSProperties, type ReactNode } from 'react'

interface ServerAvatarProps {
  nicks: string[]
  /** Its place in the pile: the higher one covers its neighbour. */
  layer: number
  isInGame?: boolean
  onOpen: () => void
  onMenu?: (position: { x: number; y: number }) => void
  children: ReactNode
}

export function ServerAvatar({ nicks, layer, isInGame, onOpen, onMenu, children }: ServerAvatarProps) {
  const tooltip = useRef<HTMLSpanElement>(null)
  return (
    <span
      className="server-avatar"
      style={{ '--server-avatar-layer': layer } as CSSProperties}
      data-in-game={isInGame || undefined}
      // Inside the card's button: the picture takes the click before the server does.
      onClick={(event) => {
        event.stopPropagation()
        onOpen()
      }}
      onContextMenu={(event) => {
        event.preventDefault()
        // The card has a menu of its own.
        event.stopPropagation()
        onMenu?.({ x: event.clientX, y: event.clientY })
      }}
      onPointerEnter={() => tooltip.current?.togglePopover(true)}
      onPointerLeave={() => tooltip.current?.togglePopover(false)}
    >
      <span className="server-avatar-picture">{children}</span>
      <span ref={tooltip} className="server-avatar-tooltip" popover="manual" aria-hidden>
        <span className="server-avatar-tooltip-text">{nicks.join('\n')}</span>
      </span>
    </span>
  )
}
