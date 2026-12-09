import { describe, expect, it } from 'vitest'
import { formatSpeed } from './format-speed'

const KILOBYTE = 1024
const MEGABYTE = KILOBYTE * 1024

describe('formatSpeed', () => {
  it('usa KB/s abaixo de 1 MB/s', () => {
    expect(formatSpeed(512 * KILOBYTE)).toBe('512 KB/s')
  })

  it('usa vírgula e uma casa até 10 MB/s', () => {
    expect(formatSpeed(1.5 * MEGABYTE)).toBe('1,5 MB/s')
  })

  it('arredonda a partir de 10 MB/s', () => {
    expect(formatSpeed(24.4 * MEGABYTE)).toBe('24 MB/s')
  })
})
