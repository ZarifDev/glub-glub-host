import { faChevronLeft } from '@fortawesome/free-solid-svg-icons'
import { IconButton } from '../icon-button/IconButton'

export function BackButton({ onBack }: { onBack: () => void }) {
  return <IconButton icon={faChevronLeft} label="Voltar" onClick={onBack} />
}
