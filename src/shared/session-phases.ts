import type { SessionPhase } from './contract'

/** Phases in which the world is in use, so group, world and folder changes must wait. */
const ACTIVE_PHASES: SessionPhase[] = ['checking', 'downloading', 'starting', 'hosting', 'saving', 'stopping']

export const isActivePhase = (phase: SessionPhase): boolean => ACTIVE_PHASES.includes(phase)
