import { useEffect, useState } from 'react'
import type { HostingMode } from '../../../../shared/contract'
import { Button } from '../../components/button/Button'
import { ConfirmDialog } from '../../components/confirm-action/ConfirmDialog'
import { ListGroup } from '../../components/list-group/ListGroup'
import { Screen } from '../../components/screen/Screen'
import { SelectRow } from '../../components/select-row/SelectRow'
import { ServerActions } from '../../components/server-actions/ServerActions'
import { ServerStatus } from '../../components/server-status/ServerStatus'
import { isPreviewTransfer, PREVIEW_STATES, previewSnapshot, type PreviewState } from './preview-states'

const PHASE_DURATION_MS = 1_600
const TRANSFER_DURATION_MS = 5_000
const PROGRESS_REFRESH_MS = 150
const EXAMPLE_COMPLETION = 0.46
const STOP_SEQUENCE: PreviewState[] = ['stopping', 'backup', 'saving', 'idle']

interface ServerPreviewScreenProps {
  name: string
  playerName: string
  onBack: () => void
}

export function ServerPreviewScreen({ name, playerName, onBack }: ServerPreviewScreenProps) {
  const [sequence, setSequence] = useState<PreviewState[]>(['idle'])
  const [completion, setCompletion] = useState(EXAMPLE_COMPLETION)
  const [isConfirming, setIsConfirming] = useState(false)
  const [startedAt] = useState(() => new Date().toISOString())
  const state = sequence[0]
  const isPlaying = sequence.length > 1
  const { status, sync } = previewSnapshot(state, playerName, startedAt, completion)

  useEffect(() => {
    if (!isPlaying) return
    const isTransfer = isPreviewTransfer(state)
    const duration = isTransfer ? TRANSFER_DURATION_MS : PHASE_DURATION_MS
    const start = performance.now()
    const progress = isTransfer
      ? setInterval(() => setCompletion(Math.min(1, (performance.now() - start) / duration)), PROGRESS_REFRESH_MS)
      : undefined
    const advance = setTimeout(() => {
      setCompletion(0)
      setSequence(sequence.slice(1))
    }, duration)
    return () => {
      clearInterval(progress)
      clearTimeout(advance)
    }
  }, [isPlaying, sequence, state])

  const choose = (value: string) => {
    const chosen = PREVIEW_STATES.find((option) => option.value === value)
    if (!chosen) return
    setCompletion(EXAMPLE_COMPLETION)
    setSequence([chosen.value])
  }
  const play = (mode: HostingMode) => {
    setCompletion(0)
    setSequence(['checking', 'downloading', 'starting', mode === 'lan' ? 'lan' : 'hosting'])
  }
  const stop = () => {
    setIsConfirming(false)
    setCompletion(0)
    setSequence(state === 'checking' || state === 'starting' ? ['idle'] : STOP_SEQUENCE)
  }

  return (
    <Screen title="Prévia do servidor" onBack={onBack}>
      <ServerStatus
        title={name}
        status={status}
        sync={sync}
        recovery={status.recovery && {
          action: status.recovery,
          onClick: () => status.recovery === 'retry' ? play('server') : choose('idle')
        }}
      />
      <ServerActions
        status={status}
        sync={sync}
        isPlayBlocked={false}
        isPlayBusy={false}
        isStopBusy={false}
        isCancelBusy={false}
        onPlay={play}
        onStop={stop}
        onCancelTransfer={() => choose('idle')}
        canClose
        onClose={() => setIsConfirming(true)}
      />
      <ListGroup hasFields>
        <SelectRow label="Estado simulado" options={[...PREVIEW_STATES]} value={state} onChange={choose} />
      </ListGroup>
      <Button label="Sair da prévia" variant="danger-secondary" onClick={onBack} />
      {isConfirming && (
        <ConfirmDialog
          title="Fechar servidor simulado?"
          warning="A prévia vai passar pelos estados de encerramento e envio."
          confirmLabel="Fechar"
          onConfirm={stop}
          onCancel={() => setIsConfirming(false)}
        />
      )}
    </Screen>
  )
}
