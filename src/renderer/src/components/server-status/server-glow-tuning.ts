export type AnimatedGlowAppearance = 'open' | 'starting' | 'transfer' | 'stopping'
export const GLOW_PLAYBACK_OPTIONS = [
  { value: 'continuous', label: 'Contínuo' },
  { value: 'loop', label: 'Loop repetido' },
  { value: 'static', label: 'Estático' }
] as const
export type GlowPlayback = (typeof GLOW_PLAYBACK_OPTIONS)[number]['value']
export const GLOW_COLOR_ROLES = ['backdrop', 'ambient', 'crest', 'light', 'cool', 'warm'] as const
export type GlowColorRole = (typeof GLOW_COLOR_ROLES)[number]
export type GlowPalette = Partial<Record<GlowColorRole, string>>

export interface ServerGlowTuning {
  playback: GlowPlayback
  speed: number
  morphSpeed: number
  direction: number
  shape: number
  turbulence: number
  definition: number
  color: number
  yellow: number
  saturation: number
  position: number
  softness: number
  drift: number
  pointer: number
  size: number
  stretch: number
  formAngle: number
  baseWarp: number
  palette?: GlowPalette
}

export type ServerGlowProfiles = Partial<Record<AnimatedGlowAppearance, ServerGlowTuning>>

export const GLOW_NUMERIC_KEYS = [
  'speed', 'direction', 'morphSpeed', 'shape', 'drift', 'turbulence', 'size', 'stretch', 'formAngle', 'definition', 'softness',
  'pointer', 'color', 'saturation', 'position', 'yellow'
] as const
export type GlowNumericKey = (typeof GLOW_NUMERIC_KEYS)[number]
export const GLOW_POSITION_MAX = 100
export const DEGREES_PER_TURN = 360
export const RADIANS_PER_DEGREE = Math.PI / (DEGREES_PER_TURN / 2)

export function normalizeGlowValue(key: GlowNumericKey, value: number): number {
  if (key === 'direction' || key === 'formAngle') return value % DEGREES_PER_TURN
  return Math.min(key === 'position' ? GLOW_POSITION_MAX : Number.MAX_SAFE_INTEGER, Math.max(0, value))
}

export const hexGlowColor = /^#[0-9a-f]{6}$/i

const DEFAULT_WARP: Record<AnimatedGlowAppearance, number> = {
  open: 0.065, starting: 0.13, transfer: 0.16, stopping: 0.12
}

export function defaultGlowTuning(appearance: AnimatedGlowAppearance): ServerGlowTuning {
  const speed = appearance === 'open' ? 140 : 400
  return {
    playback: 'continuous',
    speed, morphSpeed: speed, direction: 0,
    shape: 260, turbulence: 85, definition: 0, color: 100, yellow: 85,
    saturation: 100, position: 76, softness: 100, drift: 75, pointer: 100,
    size: 105, stretch: 110, formAngle: 12, baseWarp: DEFAULT_WARP[appearance]
  }
}

export function glowPaletteName(appearance: AnimatedGlowAppearance) {
  return appearance === 'open' || appearance === 'stopping' ? appearance : 'transfer'
}

export function resolveGlowPalette(appearance: AnimatedGlowAppearance, palette: GlowPalette | undefined, styles: Pick<CSSStyleDeclaration, 'getPropertyValue'>): GlowPalette {
  const name = glowPaletteName(appearance)
  return Object.fromEntries(GLOW_COLOR_ROLES.flatMap((role) => {
    const color = palette?.[role] ?? styles.getPropertyValue(`--server-${name}-${role}`).trim()
    return hexGlowColor.test(color) ? [[role, color]] : []
  }))
}

export function isAnimatedGlow(appearance: string): appearance is AnimatedGlowAppearance {
  return appearance === 'open' || appearance === 'starting' || appearance === 'transfer' || appearance === 'stopping'
}
