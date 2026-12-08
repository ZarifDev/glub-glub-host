import type { ReactNode } from 'react'

interface GroupProps {
  title?: string
  children: ReactNode
}

export function Group({ title, children }: GroupProps) {
  return (
    <section className="group">
      {title && <h2 className="group-title">{title}</h2>}
      <div className="group-body">{children}</div>
    </section>
  )
}
