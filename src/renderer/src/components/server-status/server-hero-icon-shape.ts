import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { MorphSVGPlugin } from 'gsap/MorphSVGPlugin'
import asleepSvg from './server-asleep.svg?raw'

export const HERO_ICON_VIEWBOX_SIZE = 64
const CUTOUT_SCALE = 0.5
const CUTOUT_VERTICAL_OFFSET = HERO_ICON_VIEWBOX_SIZE / 16
const outlines = new WeakMap<IconDefinition, string>()
const maskedOutlines = new WeakMap<IconDefinition, WeakMap<IconDefinition, string>>()
const morphPairs = new Map<string, Map<string, string[]>>()

function centerPath(path: string, width: number, height: number, size = HERO_ICON_VIEWBOX_SIZE, offsetY = 0, originX = 0, originY = 0): string {
  const scale = size / Math.max(width, height)
  const left = (HERO_ICON_VIEWBOX_SIZE - width * scale) / 2 - originX * scale
  const top = (HERO_ICON_VIEWBOX_SIZE - height * scale) / 2 + offsetY - originY * scale
  const segments = MorphSVGPlugin.stringToRawPath(path)
  for (const segment of segments) {
    for (let index = 0; index < segment.length; index += 2) {
      segment[index] = segment[index] * scale + left
      segment[index + 1] = segment[index + 1] * scale + top
    }
  }
  return MorphSVGPlugin.rawPathToString(segments)
}

function fontAwesomePath({ icon: [width, height, , , path] }: IconDefinition, size?: number, offsetY?: number) {
  return centerPath(Array.isArray(path) ? path.join(' ') : path, width, height, size, offsetY)
}

export function serverHeroIconPath(icon: IconDefinition, cutout?: IconDefinition): string {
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
    masked = `${outline} ${fontAwesomePath(cutout, HERO_ICON_VIEWBOX_SIZE * CUTOUT_SCALE, CUTOUT_VERTICAL_OFFSET)}`
    masks.set(cutout, masked)
  }
  return masked
}

export function prepareHeroIconMorph(settledPath: string | undefined, target: string): string[] | undefined {
  if (!settledPath || settledPath === target) return undefined
  let targets = morphPairs.get(settledPath)
  if (!targets) {
    targets = new Map()
    morphPairs.set(settledPath, targets)
  }
  let pair = targets.get(target)
  if (!pair) {
    pair = MorphSVGPlugin.normalizeStrings(settledPath, target, { shapeIndex: 'auto' })
    targets.set(target, pair)
  }
  return pair
}

let asleepPath: string | undefined

export function serverAsleepPath(): string {
  if (asleepPath) return asleepPath
  const svg = new DOMParser().parseFromString(asleepSvg, 'image/svg+xml').documentElement
  const [originX, originY, width, height] = (svg.getAttribute('viewBox') ?? '').split(/\s+/).map(Number)
  const paths = Array.from(svg.querySelectorAll('path'), (path) => path.getAttribute('d')).filter(Boolean).join(' ')
  asleepPath = centerPath(paths, width, height, HERO_ICON_VIEWBOX_SIZE, 0, originX, originY)
  return asleepPath
}
