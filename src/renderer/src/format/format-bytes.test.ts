import { describe, expect, it } from 'vitest'
import { formatMegabytes, formatTransferred } from './format-bytes'

const MEGABYTE = 1024 * 1024

describe('formatMegabytes', () => {
  it('arredonda sem decimais', () => {
    expect(formatMegabytes(12.4 * MEGABYTE)).toBe('12')
    expect(formatMegabytes(12.6 * MEGABYTE)).toBe('13')
  })
})

describe('formatTransferred', () => {
  it('mostra feito de total em MB', () => {
    expect(formatTransferred(12 * MEGABYTE, 46 * MEGABYTE)).toBe('12 de 46 MB')
  })
})
