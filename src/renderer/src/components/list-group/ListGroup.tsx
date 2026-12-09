import type { ReactNode } from 'react'
import './list-group.css'

interface ListGroupProps {
  title?: string
  hasFields?: boolean
  children: ReactNode
}

export function ListGroup({ title, hasFields, children }: ListGroupProps) {
  return (
    <section className="list-group">
      {title && <h2 className="list-group-title">{title}</h2>}
      <div className="list-group-body" data-fields={hasFields || undefined}>
        {children}
      </div>
    </section>
  )
}
