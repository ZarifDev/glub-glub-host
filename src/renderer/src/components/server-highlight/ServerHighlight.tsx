import { useState } from 'react'
import type { CSSProperties } from 'react'
import './server-highlight.css'

type MoveDirection = 'down' | 'up'

interface ServerHighlightProps {
  activeIndex: number
  itemCount: number
}

export function ServerHighlight({ activeIndex, itemCount }: ServerHighlightProps) {
  const [move, setMove] = useState<{ index: number; direction: MoveDirection }>({ index: activeIndex, direction: 'down' })
  if (move.index !== activeIndex) setMove({ index: activeIndex, direction: activeIndex > move.index ? 'down' : 'up' })

  const position = { '--highlight-index': activeIndex, '--highlight-count': itemCount } as CSSProperties
  return (
    <div className="server-highlight-track" aria-hidden style={position}>
      <div className="server-highlight" data-direction={move.direction} />
    </div>
  )
}
