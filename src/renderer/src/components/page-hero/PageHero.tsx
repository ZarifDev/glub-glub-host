import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import '../server-status/server-status.css'
import './page-hero.css'

export interface PageHeroProps {
  title: string
  icon: IconDefinition
  /** Missing while it is still being read. */
  summary?: string
}

/** The same card the server opens with, for the pages that have no state to show on it. */
export function PageHero({ title, icon, summary }: PageHeroProps) {
  return (
    <section className="server-hero" data-appearance="neutral">
      <div className="server-hero-heading">
        <h1 className="screen-title">{title}</h1>
        <p className="server-hero-feedback">{summary ?? '\u00a0'}</p>
      </div>
      <div className="server-hero-status" aria-hidden="true">
        <FontAwesomeIcon className="page-hero-icon" icon={icon} />
      </div>
    </section>
  )
}
