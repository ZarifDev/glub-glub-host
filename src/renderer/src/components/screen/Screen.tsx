import type { ReactNode } from 'react'
import { BackButton } from '../back-button/BackButton'
import { ScreenFrame } from '../screen-frame/ScreenFrame'
import './screen.css'
import { submitWith } from './submit-with'

interface ScreenProps {
  title?: ReactNode
  onBack?: () => void
  onSubmit?: () => void
  footer?: ReactNode
  children?: ReactNode
}

export function Screen({ title, onBack, onSubmit, footer, children }: ScreenProps) {
  return (
    <ScreenFrame>
      <form className="screen" noValidate onSubmit={submitWith(onSubmit)}>
        {title != null && (
          <header className="screen-header">
            {onBack && (
              <div className="screen-back">
                <BackButton onBack={onBack} />
              </div>
            )}
            <div className="screen-heading">
              <h1 className="screen-title">{title}</h1>
            </div>
          </header>
        )}
        <div className="screen-body">{children}</div>
        {footer && <footer className="screen-footer">{footer}</footer>}
      </form>
    </ScreenFrame>
  )
}
