import { faCopy, faRotateLeft } from '@fortawesome/free-solid-svg-icons'
import { useLayoutEffect, useState } from 'react'
import { useCopy } from '../../hooks/use-copy'
import { CopyFeedback } from '../copy-feedback/CopyFeedback'
import { IconButton } from '../icon-button/IconButton'
import { parseSurfaceToken, readSavedSurface, toCss, type CardSurface } from './card-surface'

if (import.meta.env.DEV) void import('./card-color-tuning.css')

const CARD_TOKEN = '--surface-raised'
const STORAGE_KEY = 'dev-card-surface'

/** Only while developing: tries another colour on the cards of every screen, before it becomes the token. */
export function CardColorTuning() {
  const [tried, setTried] = useState(() => readSavedSurface(window.localStorage.getItem(STORAGE_KEY)))
  const { isCopied, errorMessage, copy } = useCopy()
  const root = document.documentElement
  useLayoutEffect(() => {
    if (!tried) {
      root.style.removeProperty(CARD_TOKEN)
      window.localStorage.removeItem(STORAGE_KEY)
      return
    }
    root.style.setProperty(CARD_TOKEN, toCss(tried))
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tried))
  }, [tried, root])
  const shown = tried ?? parseSurfaceToken(getComputedStyle(root).getPropertyValue(CARD_TOKEN))
  const change = (changed: Partial<CardSurface>) => setTried({ ...shown, ...changed })
  return (
    <div className="card-color-tuning">
      <input type="color" aria-label="Cor dos cartões" title="Cor dos cartões" value={shown.color} onChange={(event) => change({ color: event.target.value })} />
      <input type="range" aria-label="Opacidade dos cartões" title={`Opacidade ${shown.opacity}%`} min={0} max={100} value={shown.opacity} onChange={(event) => change({ opacity: Number(event.target.value) })} />
      <span className="copy-anchor">
        <IconButton icon={faCopy} label="Copiar cor" onClick={() => void copy(`${shown.color} ${shown.opacity}%`)} />
        <CopyFeedback isCopied={isCopied} hasFailed={errorMessage !== undefined} />
      </span>
      <IconButton icon={faRotateLeft} label="Usar a cor padrão" isDisabled={!tried} onClick={() => setTried(undefined)} />
    </div>
  )
}
