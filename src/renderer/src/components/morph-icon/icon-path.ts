import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { MorphSVGPlugin } from 'gsap/MorphSVGPlugin'

export const ICON_VIEWBOX_SIZE = 64
const ICON_CENTER = ICON_VIEWBOX_SIZE / 2
export const COLLAPSED_ICON_PATH = `M${ICON_CENTER} ${ICON_CENTER}C${ICON_CENTER} ${ICON_CENTER} ${ICON_CENTER} ${ICON_CENTER} ${ICON_CENTER} ${ICON_CENTER}Z`
const CUTOUT_SCALE = 0.5
const CUTOUT_VERTICAL_OFFSET = ICON_VIEWBOX_SIZE / 16
const MAX_CACHED_MORPHS = 128
const CURVE_SAMPLES = 32
const outlines = new WeakMap<IconDefinition, string>()
const maskedOutlines = new WeakMap<IconDefinition, WeakMap<IconDefinition, string>>()
const morphPairs = new Map<string, string[]>()
const fullSizePaths = new Map<string, string>()

interface IconBounds {
  width: number
  height: number
  x?: number
  y?: number
}

interface IconPlacement {
  size?: number
  offsetY?: number
}

export function centerIconPath(
  path: string,
  { width, height, x = 0, y = 0 }: IconBounds,
  { size = ICON_VIEWBOX_SIZE, offsetY = 0 }: IconPlacement = {}
): string {
  const scale = size / Math.max(width, height)
  const left = (ICON_VIEWBOX_SIZE - width * scale) / 2 - x * scale
  const top = (ICON_VIEWBOX_SIZE - height * scale) / 2 + offsetY - y * scale
  const segments = MorphSVGPlugin.stringToRawPath(path)
  for (const segment of segments) {
    for (let index = 0; index < segment.length; index += 2) {
      segment[index] = segment[index] * scale + left
      segment[index + 1] = segment[index + 1] * scale + top
    }
  }
  return MorphSVGPlugin.rawPathToString(segments)
}

function fontAwesomePath({ icon: [width, height, , , path] }: IconDefinition, placement?: IconPlacement) {
  return centerIconPath(Array.isArray(path) ? path.join(' ') : path, { width, height }, placement)
}

export function getIconPath(icon: IconDefinition, cutout?: IconDefinition): string {
  let outline = outlines.get(icon)
  if (!outline) {
    outline = fontAwesomePath(icon)
    outlines.set(icon, outline)
  }
  if (!cutout) return outline
  let masks = maskedOutlines.get(icon)
  if (!masks) {
    masks = new WeakMap()
    maskedOutlines.set(icon, masks)
  }
  let masked = masks.get(cutout)
  if (!masked) {
    const placement = { size: ICON_VIEWBOX_SIZE * CUTOUT_SCALE, offsetY: CUTOUT_VERTICAL_OFFSET }
    masked = `${outline} ${fontAwesomePath(cutout, placement)}`
    masks.set(cutout, masked)
  }
  return masked
}

/** Points along the drawn line: a curve's control points reach past it, which would shrink the icon. */
export function getDrawnPoints(path: string): [number, number][] {
  return MorphSVGPlugin.stringToRawPath(path).flatMap((segment) => {
    const points: [number, number][] = [[segment[0], segment[1]]]
    for (let start = 0; start + 7 < segment.length; start += 6) {
      for (let step = 1; step <= CURVE_SAMPLES; step++) {
        const t = step / CURVE_SAMPLES
        const u = 1 - t
        const at = (axis: number): number =>
          u * u * u * segment[start + axis] + 3 * u * u * t * segment[start + axis + 2] + 3 * u * t * t * segment[start + axis + 4] + t * t * t * segment[start + axis + 6]
        points.push([at(0), at(1)])
      }
    }
    return points
  })
}

/** The icon as large as the drawing area allows: Font Awesome leaves a different margin around each one. */
export function getFullSizeIconPath(icon: IconDefinition, cutout?: IconDefinition): string {
  const path = getIconPath(icon, cutout)
  const known = fullSizePaths.get(path)
  if (known) return known
  const points = getDrawnPoints(path)
  const across = points.map(([horizontal]) => horizontal)
  const down = points.map(([, vertical]) => vertical)
  const [x, y] = [Math.min(...across), Math.min(...down)]
  const fullSize = centerIconPath(path, { x, y, width: Math.max(...across) - x, height: Math.max(...down) - y })
  fullSizePaths.set(path, fullSize)
  return fullSize
}

export function prepareIconMorph(settledPath: string | undefined, target: string): string[] | undefined {
  if (!settledPath || settledPath === target) return undefined
  const key = `${settledPath}\0${target}`
  const cached = morphPairs.get(key)
  if (cached) return cached
  const pair = MorphSVGPlugin.normalizeStrings(settledPath, target, { shapeIndex: 'auto' })
  if (morphPairs.size >= MAX_CACHED_MORPHS) {
    const oldest = morphPairs.keys().next()
    if (!oldest.done) morphPairs.delete(oldest.value)
  }
  morphPairs.set(key, pair)
  return pair
}
