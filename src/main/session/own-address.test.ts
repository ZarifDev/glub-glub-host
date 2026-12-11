import { describe, expect, it } from 'vitest'
import { isOwnAddress } from './own-address'

describe('isOwnAddress', () => {
  it('knows this PC however the server writes it, and nobody else', () => {
    expect(isOwnAddress('127.0.0.1')).toBe(true)
    expect(isOwnAddress('[::1]')).toBe(true)
    expect(isOwnAddress('[0:0:0:0:0:0:0:1]')).toBe(true)
    expect(isOwnAddress('203.0.113.7')).toBe(false)
  })
})
