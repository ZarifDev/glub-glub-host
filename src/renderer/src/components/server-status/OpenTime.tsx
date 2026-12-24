import { faClock } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { formatElapsed } from '../../format/format-elapsed'
import { formatTime } from '../../format/format-moment'
import { useVisibleRefresh } from '../../hooks/use-visible-refresh'

const TICK_MS = 1_000

/** How long the server has been open, counting. */
export function OpenTime({ startedAt }: { startedAt: string }) {
  useVisibleRefresh(TICK_MS)
  return (
    <span className="server-hero-open-time" title={`Aberto desde ${formatTime(startedAt)}`}>
      <FontAwesomeIcon icon={faClock} aria-label="Tempo aberto" /> {formatElapsed(Date.now() - Date.parse(startedAt))}
    </span>
  )
}
