import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { useLayoutEffect, useRef } from 'react'
import './context-menu.css'

export interface MenuItem {
  label: string
  icon: IconDefinition
  isDestructive?: boolean
  isDisabled?: boolean
  onSelect: () => void
}

export interface MenuPosition {
  x: number
  y: number
}

/** Opens where the pointer is, kept inside the window. A click outside or Esc closes it. */
export function ContextMenu({ position, items, onClose }: { position: MenuPosition; items: MenuItem[]; onClose: () => void }) {
  const menu = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = menu.current!
    element.showPopover()
    element.style.left = `${Math.min(position.x, window.innerWidth - element.offsetWidth)}px`
    element.style.top = `${Math.min(position.y, window.innerHeight - element.offsetHeight)}px`
  }, [position])

  return (
    <div ref={menu} className="context-menu" popover="auto" role="menu" onToggle={(event) => event.newState === 'closed' && onClose()}>
      {items.map((item) => (
        <button
          key={item.label}
          className="context-menu-item"
          type="button"
          role="menuitem"
          data-destructive={item.isDestructive || undefined}
          disabled={item.isDisabled}
          onClick={() => {
            onClose()
            item.onSelect()
          }}
        >
          <FontAwesomeIcon icon={item.icon} />
          {item.label}
        </button>
      ))}
    </div>
  )
}
