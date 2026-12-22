import type { ReactNode } from 'react'
import { BackButton } from '../back-button/BackButton'
import { PageHero, type PageHeroProps } from '../page-hero/PageHero'
import { ScreenFrame } from '../screen-frame/ScreenFrame'
import './screen.css'
import { submitWith } from './submit-with'

interface ScreenProps {
  title?: ReactNode
  /** A tab or settings page, which opens with a hero. */
  page?: PageHeroProps
  onBack?: () => void
  onSubmit?: () => void
  footer?: ReactNode
  children?: ReactNode
}

export function Screen({ title, page, onBack, onSubmit, footer, children }: ScreenProps) {
  return (
    <ScreenFrame>
      <form className="screen" data-page={page ? '' : undefined} noValidate onSubmit={submitWith(onSubmit)}>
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
        {page && onBack && (
          <div className="screen-page-back">
            <BackButton onBack={onBack} />
          </div>
        )}
        <div className="screen-body">
          {page && <PageHero {...page} />}
          {children}
        </div>
        {footer && <footer className="screen-footer">{footer}</footer>}
      </form>
    </ScreenFrame>
  )
}
