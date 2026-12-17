import { expect, it } from 'vitest'
import { resolveServerGlow, resolveServerGlowTuning, SERVER_GLOW_STATE_KEYS } from '../../components/server-status/server-glow-states'
import { defaultGlowTuning, GLOW_COLOR_ROLES } from '../../components/server-status/server-glow-tuning'
import { readGlowClipboard, readGlowProfiles, readGlowSettings, writeGlowClipboard } from './use-glow-profiles'

it.each([
  ['open', 140],
  ['starting', 400],
  ['transfer', 400],
  ['stopping', 400]
] as const)('keeps defaults used to fill older %s profiles', (appearance, speed) => {
  expect(defaultGlowTuning(appearance)).toMatchObject({ speed, morphSpeed: speed, shape: 260, definition: 0, color: 100, yellow: 85 })
})

it('enables the shipped presets and resolves separately tuned transfer directions', () => {
  expect(SERVER_GLOW_STATE_KEYS.every((state) => resolveServerGlow(state))).toBe(true)
  expect(resolveServerGlowTuning('downloading')).toMatchObject({ direction: 222.134, palette: { backdrop: '#4c4171' } })
  expect(resolveServerGlowTuning('uploading')).toMatchObject({ direction: 63, palette: { backdrop: '#4c4171' } })
})

it('restores profiles by state and fills controls absent from an older preset', () => {
  expect(readGlowProfiles({
    open: { speed: 225, playback: 'static' },
    transfer: { playback: 'loop', morphSpeed: 0, color: 170, palette: { warm: '#65e1fa' } }
  })).toMatchObject({
    open: { playback: 'static', speed: 225, morphSpeed: 225, position: 76 },
    transfer: { playback: 'loop', speed: 400, morphSpeed: 0, color: 170, palette: { warm: '#65e1fa' } }
  })
})

it('keeps values above the old slider limits and validates position, colors and states', () => {
  expect(readGlowProfiles({ idle: {}, stopping: { color: 900, shape: -1, position: 120, palette: { warm: 'red' } } })).toEqual({
    stopping: {
      playback: 'continuous', speed: 400, morphSpeed: 400, direction: 0, color: 900, shape: 0,
      turbulence: 85, definition: 0, yellow: 85,
      saturation: 100, position: 100, softness: 100, drift: 75, pointer: 100,
      size: 105, stretch: 110, formAngle: 12, baseWarp: 0.12
    }
  })
})

it('restores separate angles and preserves the heading tied to tilt in older profiles', () => {
  const profiles = readGlowProfiles({
    open: { tilt: 60 },
    transfer: { formAngle: -35, direction: 315, turbulence: 180 }
  })
  expect(profiles.open?.formAngle).toBeCloseTo(12.407)
  expect(profiles.open?.direction).toBe(profiles.open?.formAngle)
  expect(profiles.transfer).toMatchObject({ formAngle: -35, direction: 315, turbulence: 180 })
})

it('identifies the copied source among several presets and accepts older single presets', () => {
  expect(readGlowClipboard('{"open":{"speed":150},"transfer":{"speed":430},"selectedAppearance":"transfer"}')).toMatchObject({
    source: 'transfer', profiles: { open: { speed: 150 }, transfer: { speed: 430 } }
  })
  expect(readGlowClipboard('{"open":{"speed":150}}').source).toBe('open')
  expect(readGlowClipboard('{"open":{"speed":150},"transfer":{"speed":430}}').source).toBeUndefined()
})

it('rejects unrelated clipboard text without producing a replacement preset', () => {
  expect(() => readGlowClipboard('texto comum')).toThrow('preset válido')
  expect(() => readGlowClipboard('{"open":{"speed":"rápido"}}')).toThrow('preset válido')
})

it('restores individual state switches alongside legacy profiles', () => {
  const settings = readGlowSettings({ open: { speed: 155 }, enabledStates: { open: false, error: true, stopping: 'false', unknown: true } })
  expect(settings.profiles.open?.speed).toBe(155)
  expect(settings.enabledStates).toEqual({ open: false, error: true })
  expect(resolveServerGlow('open', settings.enabledStates)).toBeUndefined()
  expect(resolveServerGlow('error', settings.enabledStates)).toBe('stopping')
  expect(resolveServerGlow('stopping', settings.enabledStates)).toBe('stopping')
})

it('copies inherited colors and deformation strength across appearances without replacing legacy profiles', () => {
  const source = { ...defaultGlowTuning('open'), speed: 287, palette: { light: '#bade42' } }
  const styles = { getPropertyValue: (token: string) => token.startsWith('--server-open-') ? '#009956' : '#008aff' }
  const copied = readGlowClipboard(writeGlowClipboard('open', source, styles))
  const settings = readGlowSettings({
    transfer: { speed: 410 },
    stateProfiles: { downloading: copied.profiles.open }
  })
  const applied = resolveServerGlowTuning('downloading', settings.profiles, settings.stateProfiles)
  expect(applied).toEqual({
    ...source,
    palette: Object.fromEntries(GLOW_COLOR_ROLES.map((role) => [role, role === 'light' ? '#bade42' : '#009956']))
  })
  expect(resolveServerGlowTuning('uploading', settings.profiles, settings.stateProfiles).speed).toBe(410)
})
