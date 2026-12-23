import { expect, it } from 'vitest'
import { splitIntoBatches } from './split-batches'

const sized = (...sizes: number[]) => sizes.map((size) => ({ size }))
const lengths = (batches: unknown[][]): number[] => batches.map((batch) => batch.length)

it('starts a new batch when the next item would pass the size or count limit', () => {
  expect(lengths(splitIntoBatches(sized(1, 1, 1, 1, 1), { maxBytes: 100, maxItems: 2 }))).toEqual([2, 2, 1])
  expect(lengths(splitIntoBatches(sized(6, 4, 6, 6), { maxBytes: 10 }))).toEqual([2, 1, 1])
  expect(lengths(splitIntoBatches(sized(50, 1), { maxBytes: 10 }))).toEqual([1, 1])
  expect(splitIntoBatches([], { maxBytes: 10 })).toEqual([])
})
