import { Button } from '../button/Button'
import './confirm-panel.css'

interface ConfirmPanelProps {
  title: string
  warning: string
  confirmLabel: string
  isBusy?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmPanel({ title, warning, confirmLabel, isBusy, onConfirm, onCancel }: ConfirmPanelProps) {
  return (
    <div className="confirm-panel" role="alertdialog" aria-label={title}>
      <h3 className="confirm-panel-title">{title}</h3>
      <p className="confirm-panel-warning">{warning}</p>
      <Button label={confirmLabel} variant="danger" isBusy={isBusy} onClick={onConfirm} />
      <Button label="Cancelar" variant="secondary" isDisabled={isBusy} onClick={onCancel} />
    </div>
  )
}
