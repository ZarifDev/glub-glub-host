import { expect, it } from 'vitest'
import { parseSurfaceToken, readSavedSurface, toCss } from './card-surface'

it('starts from the colour the cards have and gives it back to the page', () => {
  const surface = parseSurfaceToken(' rgba(58, 58, 60, 0.55)')
  expect(surface).toEqual({ color: '#3a3a3c', opacity: 55 })
  expect(toCss(surface)).toBe('color-mix(in srgb, #3a3a3c 55%, transparent)')
})

it('only takes back what is a colour', () => {
  expect(readSavedSurface('{"color":"#102030","opacity":80}')).toEqual({ color: '#102030', opacity: 80 })
  for (const saved of [null, '{"color":"red;","opacity":80}', '{"color":"#102030","opacity":300}']) expect(readSavedSurface(saved)).toBeUndefined()
})
