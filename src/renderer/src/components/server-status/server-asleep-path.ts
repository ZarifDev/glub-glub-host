import { centerIconPath } from '../morph-icon/icon-path'
import asleepSvg from './server-asleep.svg?raw'

let asleepPath: string | undefined

export function getServerAsleepPath(): string {
  if (asleepPath) return asleepPath
  const svg = new DOMParser().parseFromString(asleepSvg, 'image/svg+xml').documentElement
  const [x, y, width, height] = (svg.getAttribute('viewBox') ?? '').split(/\s+/).map(Number)
  const paths = Array.from(svg.querySelectorAll('path'), (path) => path.getAttribute('d')).filter(Boolean).join(' ')
  asleepPath = centerIconPath(paths, { width, height, x, y })
  return asleepPath
}
