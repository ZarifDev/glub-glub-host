import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import type { ReactNode } from 'react'
import { IconBadge, type Tone } from '../icon-badge/IconBadge'
import './state-panel.css'

interface StatePanelProps {
  icon: IconDefinition
  tone: Tone
  title: string
  detail?: ReactNode
  isSpinning?: boolean
}

export function StatePanel({ icon, tone, title, detail, isSpinning }: StatePanelProps) {
  return (
    <section className="state-panel">
      <IconBadge icon={icon} tone={tone} isSpinning={isSpinning} />
      <h2 className="state-panel-title">{title}</h2>
      {detail && <p className="state-panel-detail">{detail}</p>}
    </section>
  )
}
