import { useEffect, useState } from 'react'
import {
  SERVER_GLOW_STATE_KEYS, SERVER_GLOW_STATES, type ServerGlowSelection, type ServerGlowState, type ServerGlowStateProfiles
} from '../../components/server-status/server-glow-states'
import {
  defaultGlowTuning, GLOW_COLOR_ROLES, GLOW_NUMERIC_KEYS, GLOW_PLAYBACK_OPTIONS, hexGlowColor, isAnimatedGlow,
  normalizeGlowValue, RADIANS_PER_DEGREE, resolveGlowPalette, type AnimatedGlowAppearance, type ServerGlowProfiles, type ServerGlowTuning
} from '../../components/server-status/server-glow-tuning'

const STORAGE_KEY = 'glub-glub-host:glow-profiles'

interface GlowSettings {
  profiles: ServerGlowProfiles
  stateProfiles: ServerGlowStateProfiles
  enabledStates: ServerGlowSelection
}

function loadGlowSettings(): GlowSettings {
  try {
    const saved = typeof window === 'undefined' ? null : window.localStorage.getItem(STORAGE_KEY)
    if (saved) return readGlowSettings(JSON.parse(saved))
  } catch (error) {
    console.warn('Ajustes do gradiente não carregados', error)
  }
  return { profiles: {}, stateProfiles: {}, enabledStates: {} }
}

export function readGlowSettings(saved: unknown): GlowSettings {
  const enabledStates: ServerGlowSelection = {}
  const stateProfiles: ServerGlowStateProfiles = {}
  const root = saved && typeof saved === 'object' ? saved as Record<string, unknown> : {}
  const selection = root.enabledStates && typeof root.enabledStates === 'object' ? root.enabledStates as Record<string, unknown> : {}
  const savedStates = root.stateProfiles && typeof root.stateProfiles === 'object' ? root.stateProfiles as Record<string, unknown> : {}
  for (const state of SERVER_GLOW_STATE_KEYS) {
    if (typeof selection[state] === 'boolean') enabledStates[state] = selection[state]
    const tuning = readGlowTuning(SERVER_GLOW_STATES[state].appearance, savedStates[state])
    if (tuning) stateProfiles[state] = tuning
  }
  return { profiles: readGlowProfiles(saved), stateProfiles, enabledStates }
}

export function readGlowProfiles(saved: unknown): ServerGlowProfiles {
  if (!saved || typeof saved !== 'object') return {}
  const profiles: ServerGlowProfiles = {}
  for (const [appearance, preset] of Object.entries(saved)) {
    if (!isAnimatedGlow(appearance)) continue
    const tuning = readGlowTuning(appearance, preset)
    if (tuning) profiles[appearance] = tuning
  }
  return profiles
}

function readGlowTuning(appearance: AnimatedGlowAppearance, saved: unknown): ServerGlowTuning | undefined {
  if (!saved || typeof saved !== 'object') return undefined
  const preset = saved as Record<string, unknown>
  const tuning = defaultGlowTuning(appearance)
  const playback = GLOW_PLAYBACK_OPTIONS.find((option) => option.value === preset.playback)
  let hasNumericSetting = false
  if (playback) tuning.playback = playback.value
  for (const key of GLOW_NUMERIC_KEYS) {
    const value = preset[key]
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    tuning[key] = normalizeGlowValue(key, value)
    hasNumericSetting = true
  }
  if (typeof preset.baseWarp === 'number' && Number.isFinite(preset.baseWarp) && preset.baseWarp >= 0) {
    tuning.baseWarp = preset.baseWarp
    hasNumericSetting = true
  }
  if (typeof preset.morphSpeed !== 'number' || !Number.isFinite(preset.morphSpeed)) tuning.morphSpeed = tuning.speed
  if (typeof preset.formAngle !== 'number' && typeof preset.tilt === 'number' && Number.isFinite(preset.tilt)) {
    const formAngle = Math.atan((preset.tilt / 100 - 0.5) * 2.2) / RADIANS_PER_DEGREE
    tuning.formAngle = formAngle
    if (typeof preset.direction !== 'number') tuning.direction = formAngle
    hasNumericSetting = true
  }
  const colors = preset.palette && typeof preset.palette === 'object' ? preset.palette as Record<string, unknown> : {}
  const palette = GLOW_COLOR_ROLES.flatMap((role) => {
    const color = colors[role]
    return typeof color === 'string' && hexGlowColor.test(color) ? [[role, color] as const] : []
  })
  if (palette.length) tuning.palette = Object.fromEntries(palette)
  return playback || hasNumericSetting || palette.length ? tuning : undefined
}

export function readGlowClipboard(text: string) {
  let saved: unknown
  try {
    saved = JSON.parse(text)
  } catch {
    throw new Error('O texto copiado não é um preset válido.')
  }
  const profiles = readGlowProfiles(saved)
  const keys = Object.keys(profiles).filter(isAnimatedGlow)
  const selected = saved && typeof saved === 'object' && 'selectedAppearance' in saved ? saved.selectedAppearance : undefined
  if (typeof selected === 'string' && isAnimatedGlow(selected) && profiles[selected]) {
    return { profiles, source: selected }
  }
  if (!keys.length) throw new Error('O texto copiado não é um preset válido.')
  return { profiles, source: keys.length === 1 ? keys[0] : undefined }
}

export function writeGlowClipboard(appearance: AnimatedGlowAppearance, tuning: ServerGlowTuning, styles: Pick<CSSStyleDeclaration, 'getPropertyValue'>) {
  const palette = resolveGlowPalette(appearance, tuning.palette, styles)
  return JSON.stringify({ selectedAppearance: appearance, [appearance]: { ...tuning, palette } }, null, 2)
}

export function useGlowProfiles() {
  const [settings, setSettings] = useState(loadGlowSettings)
  const [saveError, setSaveError] = useState<string>()
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        ...settings.profiles, stateProfiles: settings.stateProfiles, enabledStates: settings.enabledStates
      }))
      setSaveError(undefined)
    } catch (error) {
      console.warn('Ajustes do gradiente não salvos', error)
      setSaveError('Não foi possível salvar os ajustes.')
    }
  }, [settings])

  const setStateProfile = (state: ServerGlowState, tuning: ServerGlowTuning) => {
    setSettings((current) => ({ ...current, stateProfiles: { ...current.stateProfiles, [state]: tuning } }))
  }
  const setGlowEnabled = (state: ServerGlowState, enabled: boolean) => {
    setSettings((current) => ({ ...current, enabledStates: { ...current.enabledStates, [state]: enabled } }))
  }
  return { ...settings, setStateProfile, setGlowEnabled, saveError }
}
