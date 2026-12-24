const HEX_BASE = 16
const FULL_OPACITY = 100
const HEX_COLOR = /^#[\da-f]{6}$/i

export interface CardSurface {
  /** As the colour field gives it, such as #3a3a3c. */
  color: string
  /** From 0 to 100. */
  opacity: number
}

/** Out of a token such as rgba(58, 58, 60, 0.55). */
export function parseSurfaceToken(token: string): CardSurface {
  const [red = 0, green = 0, blue = 0, alpha = 1] = (token.match(/[\d.]+/g) ?? []).map(Number)
  const color = `#${[red, green, blue].map((channel) => channel.toString(HEX_BASE).padStart(2, '0')).join('')}`
  return { color, opacity: Math.round(alpha * FULL_OPACITY) }
}

export const toCss = ({ color, opacity }: CardSurface): string => `color-mix(in srgb, ${color} ${opacity}%, transparent)`

/** What was tried before, unless what is saved is not one. */
export function readSavedSurface(saved: string | null): CardSurface | undefined {
  try {
    const { color, opacity } = JSON.parse(saved ?? '{}') as Partial<CardSurface>
    return color && HEX_COLOR.test(color) && typeof opacity === 'number' && opacity >= 0 && opacity <= FULL_OPACITY ? { color, opacity } : undefined
  } catch (error) {
    console.warn('Cor de teste do cartão não lida', error)
    return undefined
  }
}
