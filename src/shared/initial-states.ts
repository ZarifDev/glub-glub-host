import type { JoinState, LocalProfile, SessionStatus, UpdateState } from './contract'

export const EMPTY_PROFILE: LocalProfile = { playerName: '', hasAcceptedEula: false, groups: [] }
export const IDLE_SESSION_STATUS: SessionStatus = { phase: 'idle', players: [] }
export const IDLE_JOIN_STATE: JoinState = { phase: 'idle' }
export const NO_UPDATE_STATE: UpdateState = { phase: 'none' }
