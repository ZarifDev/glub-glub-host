import { expect, it } from 'vitest'
import { formatElapsed } from './format-elapsed'

it('counts as a stopwatch does', () => {
  expect([-5_000, 7_900, 247_000, 3_847_000, 90_000_000].map(formatElapsed)).toEqual(['0:00', '0:07', '4:07', '1:04:07', '25:00:00'])
})
