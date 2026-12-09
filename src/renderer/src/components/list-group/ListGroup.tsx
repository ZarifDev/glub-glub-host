import type { ReactNode } from 'react'
import './list-group.css'

interface ListGroupProps {
  title?: string
  children: ReactNode
}

export function ListGroup({ title, children }: ListGroupProps) {
  return (
    <section className="list-group">
      {title && <h2 className="list-group-title">{title}</h2>}
      <div className="list-group-body">{children}</div>
    </section>
  )
}
