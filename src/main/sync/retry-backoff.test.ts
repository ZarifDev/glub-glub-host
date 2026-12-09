import { describe, expect, it } from 'vitest'
import { retryDelay } from './retry-backoff'

describe('retryDelay', () => {
  it('doubles from 15 s and stops growing at 5 min', () => {
    expect([1, 2, 3, 4, 5, 6, 50].map(retryDelay)).toEqual([15_000, 30_000, 60_000, 120_000, 240_000, 300_000, 300_000])
  })
})
