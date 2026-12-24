import { faCircleCheck, faCircleXmark, faCloudArrowDown, faCloudArrowUp, faEarthAmericas, faFolder, faSpinner, faXmark } from '@fortawesome/free-solid-svg-icons'
import type { RecoveryAction, SessionStatus, SyncStatus, TransferProgress } from '../../../../shared/contract'
import { CHECKING_SYNC_STATUS, IDLE_SESSION_STATUS } from '../../../../shared/initial-states'
import { describeRemoteActivity } from '../../../../shared/session-phases'
import { describeTransferProgress } from '../../format/format-bytes'
import { formatTime } from '../../format/format-moment'
import { describeSession } from './describe-session'
import { describeLocalTransfer } from './local-transfer'
import { resolveServerGlow, type ServerGlowState } from './server-glow-states'

/** With the server stopped, trying again is what the buttons that open it already do. */
export const offeredRecovery = ({ phase, recovery }: SessionStatus): RecoveryAction | undefined =>
  phase === 'error' && recovery === 'retry' ? undefined : recovery

export type ServerHeroView = ReturnType<typeof describeServerHero>

export function describeServerHero(status: SessionStatus, sync: SyncStatus, actionError?: string, recovery = status.recovery) {
  const session = describeSession(status)
  const transfer = describeLocalTransfer(status, sync)
  const remoteActivity = status.phase === 'remote-host' && !status.isHostStatusUnavailable
    ? describeRemoteActivity(status)
    : undefined
  const isRemoteTransfer = remoteActivity === 'transferring'
  const isError = status.phase === 'error' || (status.phase === 'saving' && Boolean(status.recovery)) ||
    (status.phase === 'idle' && Boolean(actionError))
  const isTransferring = !isError && (Boolean(transfer) || isRemoteTransfer)
  const isStopping = status.phase === 'stopping' || remoteActivity === 'stopping'
  const isStarting = status.phase === 'checking' || status.phase === 'starting' || remoteActivity === 'starting'
  const isOpen = !isTransferring && !isStopping && !isStarting && session.tone === 'success'
  const isStopped = !isError && !isTransferring && status.phase === 'idle' && session.tone === 'muted' &&
    (!status.isLookingForHost || status.lastKnownAvailability === 'closed')
  const progress = isTransferring && transfer
    ? describeTransferProgress(transfer.source === 'session' ? status.progress : sync.progress)
    : undefined
  const isUploading = status.phase === 'saving' || isRemoteTransfer || (transfer?.source === 'sync' && sync.phase === 'uploading')
  const glowState: ServerGlowState = isError ? 'error'
    : isStopping ? 'stopping'
    : isTransferring ? (isUploading ? 'uploading' : 'downloading')
    : isStarting ? (status.phase === 'checking' ? 'preparing' : 'starting')
    : isOpen ? 'open'
    : status.isBackingUp ? 'backup'
    : status.isHostStatusUnavailable || remoteActivity === 'unreachable' ? 'unavailable'
    : status.isLookingForHost && !isStopped ? 'lookup'
    : 'idle'
  const isWaitingForPlayer = isStarting && Boolean(status.isWaitingForPlayer)
  let icon = session.icon
  if (isWaitingForPlayer) icon = faEarthAmericas
  else if (isStopping || isStarting) icon = faSpinner
  else if (isTransferring) icon = isUploading ? faCloudArrowUp : faCloudArrowDown
  else if (isOpen) icon = faCircleCheck
  else if (isError) icon = recovery === 'choose-minecraft-folder' ? faFolder : faCircleXmark
  const hostName = status.host?.playerName
  const startedAt = isOpen && status.host?.startedAt
  let feedback = actionError || session.detail || session.title
  if (isStopping) feedback = actionError ?? (status.phase === 'stopping' ? status.message : undefined) ?? 'Parando'
  else if (isStarting) feedback = actionError ?? session.detail ?? 'Abrindo servidor'
  else if (isStopped) feedback = ['Desligado', actionError ?? session.detail].filter(Boolean).join(', ')
  else if (isTransferring) {
    const label = transfer?.source === 'sync' ? transfer.label : session.detail ?? transfer?.label ?? session.title
    feedback = [label, progress?.text].filter(Boolean).join(', ')
  } else if (isOpen && hostName && !actionError) feedback = `Aberto por ${hostName}`

  return {
    appearance: resolveServerGlow(glowState) ?? 'neutral',
    glowState,
    feedback,
    icon,
    cutout: icon === faFolder ? faXmark : undefined,
    isStopped,
    isSpinning: !isWaitingForPlayer && (isStopping || isStarting || session.isSpinning),
    tone: isTransferring ? 'accent' as const : isError ? 'danger' as const : session.tone,
    showsProgress: isTransferring || Boolean(status.isLookingForHost && !status.lastKnownAvailability),
    fraction: progress?.fraction,
    players: isOpen && status.host ? status.players.length : undefined,
    startedAt: startedAt ? formatTime(startedAt) : undefined
  }
}

/** Before any byte goes up the files are being read, which on a hard disk takes a while. */
export function describeModsTransfer(progress: TransferProgress): ServerHeroView {
  const transfer = describeTransferProgress(progress)
  return {
    ...describeServerHero(IDLE_SESSION_STATUS, CHECKING_SYNC_STATUS),
    glowState: 'uploading',
    feedback: transfer ? `Enviando mods, ${transfer.text}` : 'Preparando mods',
    icon: faCloudArrowUp,
    isStopped: false,
    tone: 'accent',
    showsProgress: true,
    fraction: transfer?.fraction
  }
}
