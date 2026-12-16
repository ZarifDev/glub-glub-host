import { faChevronLeft } from '@fortawesome/free-solid-svg-icons'
import type { FormEvent, ReactNode } from 'react'
import { IconButton } from '../icon-button/IconButton'
import './screen.css'

interface ScreenProps {
  title?: ReactNode
  /** A short line under the title. */
  subtitle?: ReactNode
  onBack?: () => void
  headerAction?: ReactNode
  onSubmit?: () => void
  footer?: ReactNode
  children?: ReactNode
}

export function Screen({ title, subtitle, onBack, headerAction, onSubmit, footer, children }: ScreenProps) {
  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSubmit?.()
  }
  return (
    <form className="screen screen-enter" noValidate onSubmit={submit}>
      {title != null && (
        <header className="screen-header">
          {onBack && (
            <div className="screen-back">
              <IconButton icon={faChevronLeft} label="Voltar" onClick={onBack} />
            </div>
          )}
          <div className="screen-heading">
            <h1 className="screen-title">{title}</h1>
            {subtitle}
          </div>
          {headerAction}
        </header>
      )}
      <div className="screen-body">{children}</div>
      {footer && <footer className="screen-footer">{footer}</footer>}
    </form>
  )
}
