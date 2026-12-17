import { faCircleCheck, faCloudArrowDown, faFolder, faSpinner, faXmark } from '@fortawesome/free-solid-svg-icons'
import { MorphSVGPlugin } from 'gsap/MorphSVGPlugin'
import { expect, it, vi } from 'vitest'
import { HERO_ICON_VIEWBOX_SIZE, prepareHeroIconMorph, serverHeroIconPath } from './server-hero-icon-shape'

it('centers Font Awesome outlines of different proportions in the same viewBox', () => {
  for (const icon of [faCircleCheck, faCloudArrowDown, faFolder, faSpinner]) {
    const segments = MorphSVGPlugin.stringToRawPath(serverHeroIconPath(icon))
    expect(segments.length).toBeGreaterThan(0)
    for (const coordinate of segments.flat()) {
      expect(coordinate).toBeGreaterThanOrEqual(0)
      expect(coordinate).toBeLessThanOrEqual(HERO_ICON_VIEWBOX_SIZE)
    }
  }
})

it('keeps the folder cutout as part of the shape passed to MorphSVG', () => {
  const folder = MorphSVGPlugin.stringToRawPath(serverHeroIconPath(faFolder))
  const missingFolder = serverHeroIconPath(faFolder, faXmark)
  expect(MorphSVGPlugin.stringToRawPath(missingFolder).length).toBeGreaterThan(folder.length)

  const [from, to] = MorphSVGPlugin.normalizeStrings(missingFolder, serverHeroIconPath(faCircleCheck), { shapeIndex: 'auto' })
  expect(MorphSVGPlugin.stringToRawPath(from).totalPoints).toBe(MorphSVGPlugin.stringToRawPath(to).totalPoints)
})

it('reuses settled path pairs and retargets an interrupted tween from the visible contour', async () => {
  const initial = serverHeroIconPath(faCircleCheck)
  const incoming = serverHeroIconPath(faCloudArrowDown)
  const final = serverHeroIconPath(faFolder, faXmark)
  const pair = prepareHeroIconMorph(initial, incoming)
  expect(prepareHeroIconMorph(initial, incoming)).toBe(pair)
  expect(prepareHeroIconMorph(undefined, incoming)).toBeUndefined()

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
  const { gsap } = await import('./server-hero-morph')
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
