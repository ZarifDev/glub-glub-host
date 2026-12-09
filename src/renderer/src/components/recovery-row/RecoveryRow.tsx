import { faTriangleExclamation } from '@fortawesome/free-solid-svg-icons'
import type { RecoveryAction } from '../../../../shared/contract'
import { useAsyncAction } from '../../hooks/use-async-action'
import { ListRow } from '../list-row/ListRow'
import { performRecovery, RECOVERY_ICONS, RECOVERY_LABELS } from './recovery-actions'

interface RecoveryRowProps {
  message?: string
  recovery?: RecoveryAction
  onRetry: () => Promise<void> | void
}

export function RecoveryRow({ message, recovery, onRetry }: RecoveryRowProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const visibleMessage = errorMessage ?? message
  if (!recovery) return visibleMessage ? <ListRow label={visibleMessage} icon={faTriangleExclamation} iconTone="warning" /> : null

  const execute = () => run(() => performRecovery(recovery, onRetry))
  if (!visibleMessage) {
    return <ListRow label={RECOVERY_LABELS[recovery]} labelTone="accent" icon={RECOVERY_ICONS[recovery]} isBusy={isBusy} onClick={execute} />
  }
  return (
    <ListRow
      label={visibleMessage}
      action={RECOVERY_LABELS[recovery]}
      icon={faTriangleExclamation}
      iconTone={errorMessage ? 'danger' : 'warning'}
      isBusy={isBusy}
      onClick={execute}
    />
  )
}
