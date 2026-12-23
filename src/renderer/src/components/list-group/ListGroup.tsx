import type { ReactNode } from 'react'
import './list-group.css'

interface ListGroupProps {
  title?: string
  /** A list of things rather than of settings: it sits on the page, with no surface. */
  isPlain?: boolean
  children: ReactNode
}

export function ListGroup({ title, isPlain, children }: ListGroupProps) {
  return (
    <section className="list-group">
      {title && <h2 className="list-group-title">{title}</h2>}
      <div className="list-group-body" data-plain={isPlain || undefined}>
        {children}
      </div>
    </section>
  )
}
