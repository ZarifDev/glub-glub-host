import type { ReactNode } from 'react'
import './step-screen.css'

interface StepScreenProps {
  title: string
  description?: string
  actions: ReactNode
  children?: ReactNode
  bottom?: ReactNode
}

export function StepScreen({ title, description, actions, children, bottom }: StepScreenProps) {
  return (
    <main className="step-screen">
      <h1 className="step-screen-title">{title}</h1>
      {description && <p className="step-screen-description">{description}</p>}
      {children}
      <div className="step-screen-actions">{actions}</div>
      {bottom && <div className="step-screen-bottom">{bottom}</div>}
    </main>
  )
}
