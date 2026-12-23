import type { HostLock, SessionStatus, SyncStatus } from '../../../../shared/contract'
import { IDLE_SESSION_STATUS } from '../../../../shared/initial-states'
import { isActivePhase, isHostStatusPending } from '../../../../shared/session-phases'
import { describeLocalTransfer } from '../../components/server-status/local-transfer'

export const PREVIEW_STATES = [
  { value: 'idle', label: 'Desligado' },
  { value: 'checking', label: 'Preparando' },
  { value: 'downloading', label: 'Baixando o mundo' },
  { value: 'starting', label: 'Abrindo' },
  { value: 'lan-waiting', label: 'LAN esperando você' },
  { value: 'hosting', label: 'Aberto neste PC' },
  { value: 'lan', label: 'LAN aberta' },
  { value: 'remote', label: 'Aberto por outra pessoa' },
  { value: 'stopping', label: 'Parando' },
  { value: 'backup', label: 'Criando backup' },
  { value: 'saving', label: 'Enviando o mundo' },
  { value: 'sync-download', label: 'Sincronização · recebendo' },
  { value: 'sync-upload', label: 'Sincronização · enviando' },
  { value: 'lookup', label: 'Buscando servidor' },
  { value: 'unavailable', label: 'Servidor sem resposta' },
  { value: 'missing-minecraft', label: 'Pasta do Minecraft ausente' },
  { value: 'error', label: 'Erro de abertura' }
] as const

export type PreviewState = (typeof PREVIEW_STATES)[number]['value']

export function canPreviewSession(status: SessionStatus, sync: SyncStatus): boolean {
  return !isActivePhase(status.phase) && status.phase !== 'remote-host' &&
    (!isHostStatusPending(status) || status.lastKnownAvailability === 'closed') && !describeLocalTransfer(status, sync)
}

const PREVIEW_WORLD_BYTES = 128 * 1024 * 1024
const EXAMPLE_REMOTE_ADDRESS = '192.0.2.1'

interface PreviewSnapshot {
  status: SessionStatus
  sync: SyncStatus
}

export function isPreviewTransfer(state: PreviewState): boolean {
  return state === 'downloading' || state === 'saving' || state === 'sync-download' || state === 'sync-upload'
}

export function previewSnapshot(state: PreviewState, playerName: string, startedAt: string, completion: number): PreviewSnapshot {
  const idle = IDLE_SESSION_STATUS
  const sync: SyncStatus = { phase: 'disabled' }
  const progress = { doneBytes: Math.round(PREVIEW_WORLD_BYTES * completion), totalBytes: PREVIEW_WORLD_BYTES }
  const localHost: HostLock = {
    login: 'preview-local', playerName, radminIp: '', heartbeatAt: startedAt, startedAt, hasUnsentWorld: false
  }
  const remoteHost: HostLock = {
    ...localHost, login: 'preview-remote', playerName: 'Alex', radminIp: EXAMPLE_REMOTE_ADDRESS, acceptsClose: true
  }

  switch (state) {
    case 'idle': return { status: idle, sync }
    case 'checking': return { status: { ...idle, phase: state, message: 'Preparando o mundo' }, sync }
    case 'downloading': return { status: { ...idle, phase: state, message: 'Baixando o mundo', progress }, sync }
    case 'starting': return { status: { ...idle, phase: state }, sync }
    case 'lan-waiting': return { status: { ...idle, phase: 'starting', message: 'Abra Multijogador › Turma', isWaitingForPlayer: true }, sync }
    case 'hosting': return { status: { ...idle, phase: state, host: localHost, players: [playerName, 'Alex'] }, sync }
    case 'lan': return { status: { ...idle, phase: 'hosting', host: localHost, players: [playerName, 'Alex', 'Sam'] }, sync }
    case 'remote': return { status: { ...idle, phase: 'remote-host', host: remoteHost, players: ['Alex', 'Sam'] }, sync }
    case 'stopping': return { status: { ...idle, phase: state }, sync }
    case 'backup': return { status: { ...idle, phase: 'saving', message: 'Criando backup local', isBackingUp: true }, sync }
    case 'saving': return { status: { ...idle, phase: state, message: 'Enviando o mundo', progress }, sync }
    case 'sync-download': return { status: idle, sync: { phase: 'downloading', progress } }
    case 'sync-upload': return { status: idle, sync: { phase: 'uploading', progress } }
    case 'lookup': return { status: { ...idle, isLookingForHost: true }, sync }
    case 'unavailable': return { status: { ...idle, phase: 'remote-host', host: remoteHost, isHostReachable: false }, sync }
    case 'missing-minecraft': return {
      status: { ...idle, phase: 'error', message: 'Pasta do Minecraft não encontrada', recovery: 'choose-minecraft-folder' }, sync
    }
    case 'error': return { status: { ...idle, phase: 'error', message: 'Falha ao abrir o servidor', recovery: 'retry' }, sync }
  }
}
