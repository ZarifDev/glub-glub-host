import { DEFAULT_SERVER_GLOW_PRESETS } from './server-glow-presets'
import type { AnimatedGlowAppearance, ServerGlowProfiles, ServerGlowTuning } from './server-glow-tuning'

export const SERVER_GLOW_STATES = {
  idle: { label: 'Desligado', appearance: 'starting', enabled: true },
  preparing: { label: 'Preparando', appearance: 'starting', enabled: true },
  starting: { label: 'Abrindo', appearance: 'starting', enabled: true },
  open: { label: 'Aberto, incluindo LAN', appearance: 'open', enabled: true },
  stopping: { label: 'Parando', appearance: 'stopping', enabled: true },
  downloading: { label: 'Recebendo o mundo', appearance: 'transfer', enabled: true },
  uploading: { label: 'Enviando o mundo', appearance: 'transfer', enabled: true },
  backup: { label: 'Criando backup', appearance: 'transfer', enabled: true },
  lookup: { label: 'Buscando servidor', appearance: 'starting', enabled: true },
  unavailable: { label: 'Sem resposta', appearance: 'starting', enabled: true },
  error: { label: 'Erro', appearance: 'stopping', enabled: true }
} as const satisfies Record<string, { label: string; appearance: AnimatedGlowAppearance; enabled: boolean }>

export type ServerGlowState = keyof typeof SERVER_GLOW_STATES
export type ServerGlowSelection = Partial<Record<ServerGlowState, boolean>>
export type ServerGlowStateProfiles = Partial<Record<ServerGlowState, ServerGlowTuning>>

export const SERVER_GLOW_STATE_KEYS = Object.keys(SERVER_GLOW_STATES) as ServerGlowState[]

export function resolveServerGlow(state: ServerGlowState, selection?: ServerGlowSelection): AnimatedGlowAppearance | undefined {
  const option = SERVER_GLOW_STATES[state]
  return (selection?.[state] ?? option.enabled) ? option.appearance : undefined
}

export function resolveServerGlowTuning(state: ServerGlowState, profiles?: ServerGlowProfiles, stateProfiles?: ServerGlowStateProfiles): ServerGlowTuning {
  return stateProfiles?.[state] ?? profiles?.[SERVER_GLOW_STATES[state].appearance] ?? DEFAULT_SERVER_GLOW_PRESETS[state]
}
