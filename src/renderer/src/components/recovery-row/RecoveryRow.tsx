import { faTriangleExclamation } from '@fortawesome/free-solid-svg-icons'
import type { RecoveryAction } from '../../../../shared/contract'
import { useAsyncAction } from '../../hooks/use-async-action'
import { ActionRow } from '../action-row/ActionRow'
import { InfoRow } from '../info-row/InfoRow'
import { performRecovery, RECOVERY_ICONS, RECOVERY_LABELS } from './recovery-actions'

interface RecoveryRowProps {
  message?: string
  recovery?: RecoveryAction
  isDisabled?: boolean
  onRetry: () => Promise<void> | void
}

export function RecoveryRow({ message, recovery, isDisabled, onRetry }: RecoveryRowProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const visibleMessage = errorMessage ?? message
  if (!recovery) return visibleMessage ? <InfoRow label={visibleMessage} /> : null

  const execute = () => run(() => performRecovery(recovery, onRetry))
  return (
    <ActionRow
      label={visibleMessage ?? RECOVERY_LABELS[recovery]}
      actionText={visibleMessage ? RECOVERY_LABELS[recovery] : undefined}
      icon={visibleMessage ? faTriangleExclamation : RECOVERY_ICONS[recovery]}
      tone={errorMessage ? 'danger' : visibleMessage ? 'warning' : 'accent'}
      isBusy={isBusy}
      isDisabled={isDisabled}
      onClick={execute}
    />
  )
}
