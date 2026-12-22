import { faCheck, faCircleCheck, faCloudArrowDown, faFolder, faServer, faSpinner, faXmark } from '@fortawesome/free-solid-svg-icons'
import { MorphSVGPlugin } from 'gsap/MorphSVGPlugin'
import { expect, it, vi } from 'vitest'
import { COLLAPSED_ICON_PATH, getFullSizeIconPath, getIconPath, ICON_VIEWBOX_SIZE, prepareIconMorph } from './icon-path'

it('centers Font Awesome outlines of different proportions in the same viewBox', () => {
  for (const icon of [faCircleCheck, faCloudArrowDown, faFolder, faSpinner]) {
    const segments = MorphSVGPlugin.stringToRawPath(getIconPath(icon))
    expect(segments.length).toBeGreaterThan(0)
    for (const coordinate of segments.flat()) {
      expect(coordinate).toBeGreaterThanOrEqual(0)
      expect(coordinate).toBeLessThanOrEqual(ICON_VIEWBOX_SIZE)
    }
  }
})

it('draws icons of different margins at the same size', () => {
  for (const icon of [faServer, faSpinner, faFolder, faCloudArrowDown]) {
    const points = MorphSVGPlugin.stringToRawPath(getFullSizeIconPath(icon)).flat()
    const [across, down] = [0, 1].map((axis) => points.filter((_, index) => index % 2 === axis))
    const [width, height] = [across, down].map((values) => Math.max(...values) - Math.min(...values))
    expect(Math.max(width, height)).toBeCloseTo(ICON_VIEWBOX_SIZE)
  }
})

it('keeps the folder cutout as part of the shape passed to MorphSVG', () => {
  const folder = MorphSVGPlugin.stringToRawPath(getIconPath(faFolder))
  const missingFolder = getIconPath(faFolder, faXmark)
  expect(MorphSVGPlugin.stringToRawPath(missingFolder).length).toBeGreaterThan(folder.length)

  const [from, to] = MorphSVGPlugin.normalizeStrings(missingFolder, getIconPath(faCircleCheck), { shapeIndex: 'auto' })
  expect(MorphSVGPlugin.stringToRawPath(from).totalPoints).toBe(MorphSVGPlugin.stringToRawPath(to).totalPoints)
})

it('normalizes an icon to and from a collapsed outline', () => {
  const check = getIconPath(faCheck)
  for (const [from, to] of [[COLLAPSED_ICON_PATH, check], [check, COLLAPSED_ICON_PATH]]) {
    const pair = prepareIconMorph(from, to)
    expect(pair).toHaveLength(2)
    const outlines = pair!.map((path) => MorphSVGPlugin.stringToRawPath(path).totalPoints)
    expect(outlines[0]).toBeGreaterThan(0)
    expect(outlines[0]).toBe(outlines[1])
  }
})

it('reuses settled path pairs and retargets an interrupted tween from the visible contour', async () => {
  const initial = getIconPath(faCircleCheck)
  const incoming = getIconPath(faCloudArrowDown)
  const final = getIconPath(faFolder, faXmark)
  const pair = prepareIconMorph(initial, incoming)
  expect(prepareIconMorph(initial, incoming)).toBe(pair)
  expect(prepareIconMorph(undefined, incoming)).toBeUndefined()

  const attributes = new Map([['d', initial]])
  const path = {
    nodeName: 'path',
    getAttribute: vi.fn((name: string) => attributes.get(name)),
    getAttributeNS: (_namespace: string, name: string) => attributes.get(name),
    setAttribute: (name: string, value: string) => attributes.set(name, value),
    setAttributeNS: (_namespace: string, name: string, value: string) => attributes.set(name, value)
  }
  vi.stubGlobal('document', {})
  vi.stubGlobal('window', { document })
  const { gsap } = await import('./morph-engine')
  try {
    const first = gsap.to(path, { paused: true, morphSVG: { shape: incoming, precompile: pair } })
    first.progress(0.4)
    const visible = attributes.get('d')
    expect(visible).not.toBe(initial)
    expect(visible).not.toBe(incoming)
    first.kill()
    path.getAttribute.mockClear()
    const second = gsap.to(path, { paused: true, morphSVG: final })
    second.progress(0)
    const firstPathRead = path.getAttribute.mock.calls.findIndex(([name]) => name === 'd')
    expect(firstPathRead).toBeGreaterThanOrEqual(0)
    expect(path.getAttribute.mock.results[firstPathRead].value).toBe(visible)
    second.progress(1)
    expect(attributes.get('d')).toBe(final)
    second.kill()
  } finally {
    gsap.ticker.sleep()
    vi.unstubAllGlobals()
  }
})
