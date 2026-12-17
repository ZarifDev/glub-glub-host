import { expect, it } from 'vitest'
import { advanceGlowPhase, blendGlowAngle, glowFrameDelta, GLOW_FIELD_PERIOD } from './server-glow-flow'

it('keeps the elapsed time at fast and slow refresh rates and resumes without catching up after a pause', () => {
  const fastFrame = 1000 / 144
  expect(glowFrameDelta(fastFrame, 0)).toBe(fastFrame)
  expect(glowFrameDelta(40, 0)).toBe(40)
  expect(glowFrameDelta(500, 0)).toBe(0)
  expect(glowFrameDelta(516, 500)).toBe(16)
  expect(glowFrameDelta(500, undefined)).toBe(0)
})

it('moves the same distance in the same time despite uneven frames', () => {
  const elapsedFrames = [16, 18, 120, 7, 39, 250]
  const combined = elapsedFrames.reduce((elapsed, frame) => elapsed + frame, 0)
  const individual = elapsedFrames.reduce((phase, elapsed) => advanceGlowPhase(phase, elapsed, 400), 0)
  expect(individual).toBeCloseTo(advanceGlowPhase(0, combined, 400), 10)
  expect(advanceGlowPhase(0, combined, 800)).toBeCloseTo(individual * 2, 10)
})

it('wraps at the field boundary and is still at zero speed', () => {
  expect(advanceGlowPhase(GLOW_FIELD_PERIOD - 0.21, 1_000, 100)).toBeCloseTo(0.21, 10)
  expect(advanceGlowPhase(12, 10_000, 0)).toBe(12)
  expect(advanceGlowPhase(0.21, 1_000, -100)).toBeCloseTo(GLOW_FIELD_PERIOD - 0.21, 10)
})

it('turns through the shorter arc at the angle seam', () => {
  expect(blendGlowAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5)).toBeCloseTo(Math.PI)
})
