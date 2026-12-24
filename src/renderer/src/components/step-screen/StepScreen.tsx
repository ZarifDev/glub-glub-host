import type { ReactNode } from 'react'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { submitWith } from '../screen/submit-with'
import { BackButton } from '../back-button/BackButton'
import { ScreenFrame } from '../screen-frame/ScreenFrame'
import './step-screen.css'

interface StepScreenProps {
  title: string
  description?: string
  actions: ReactNode
  /** Small print at the foot of the screen. */
  note?: ReactNode
  errorMessage?: string
  children?: ReactNode
  bottom?: ReactNode
  onBack?: () => void
  onSubmit?: () => void
}

/** A short screen of the way in. Every slot has a fixed place, so the title and the actions never move. */
export function StepScreen({ title, description, actions, note, errorMessage, children, bottom, onBack, onSubmit }: StepScreenProps) {
  return (
    <ScreenFrame>
      <form className="step-screen" noValidate onSubmit={submitWith(onSubmit)}>
        <header className="step-screen-header">
          {onBack && (
            <div className="step-screen-back">
              <BackButton onBack={onBack} />
            </div>
          )}
          <h1 className="screen-title">{title}</h1>
          {description && <p className="step-screen-description">{description}</p>}
        </header>
        <div className="step-screen-lead">{children}</div>
        <div className="step-screen-actions">{actions}</div>
        <div className="step-screen-feedback"><ErrorMessage message={errorMessage} /></div>
        <div className="step-screen-rest">
          {bottom}
          {note && <div className="step-screen-note">{note}</div>}
        </div>
      </form>
    </ScreenFrame>
  )
}
