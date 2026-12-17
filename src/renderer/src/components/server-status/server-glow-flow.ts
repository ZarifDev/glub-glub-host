export const GLOW_FIELD_PERIOD = 256
const FULL_PERCENT = 100
const MILLISECONDS_PER_SECOND = 1_000
const FRAME_INTERRUPTION_MS = 100
export const GLOW_FIELD_UNITS_PER_SECOND = 0.42
const RADIANS_PER_TURN = 2 * Math.PI

export function glowFrameDelta(now: number, previousFrame: number | undefined): number {
  const elapsed = previousFrame === undefined ? 0 : now - previousFrame
  return elapsed >= FRAME_INTERRUPTION_MS ? 0 : elapsed
}

export function blendGlowAngle(current: number, target: number, blend: number): number {
  const difference = target - current
  return current + Math.atan2(Math.sin(difference), Math.cos(difference)) * blend
}

export function advanceGlowPhase(phase: number, elapsedMs: number, speedPercent: number, period = GLOW_FIELD_PERIOD): number {
  const advance = GLOW_FIELD_UNITS_PER_SECOND * (speedPercent / FULL_PERCENT) * (elapsedMs / MILLISECONDS_PER_SECOND)
  const next = (phase + advance) % period
  return next < 0 ? next + period : next
}

export function advanceGlowLoop(phase: number, elapsedMs: number, speedPercent: number): number {
  return advanceGlowPhase(phase, elapsedMs, speedPercent, RADIANS_PER_TURN)
}
