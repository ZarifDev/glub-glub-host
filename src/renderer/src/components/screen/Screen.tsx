import { faChevronLeft } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import type { FormEvent, ReactNode } from 'react'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import './screen.css'

interface ScreenProps {
  title: ReactNode
  onBack?: () => void
  onSubmit?: () => void
  footer?: ReactNode
  children?: ReactNode
}

export function Screen({ title, onBack, onSubmit, footer, children }: ScreenProps) {
  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSubmit?.()
  }
  return (
    <form className="screen" noValidate onSubmit={submit}>
      <header className="screen-header">
        {onBack && (
          <button className="screen-back" type="button" aria-label="Voltar" onMouseDown={skipMouseFocus} onClick={onBack}>
            <FontAwesomeIcon icon={faChevronLeft} />
          </button>
        )}
        <h1 className="screen-title">{title}</h1>
      </header>
      <div className="screen-body">{children}</div>
      {footer && <footer className="screen-footer">{footer}</footer>}
    </form>
  )
}
