import { describe, expect, it } from 'vitest'
import { peerAddressOf, sourceAddressFor } from './peer-address'

describe('peer address through the bridge', () => {
  it('keeps who is who, and never turns a friend into this PC', () => {
    expect(peerAddressOf(sourceAddressFor('26.10.20.30'))).toBe('26.10.20.30')
    expect(peerAddressOf(sourceAddressFor('::ffff:26.10.20.30'))).toBe('26.10.20.30')
    expect(sourceAddressFor('26.0.0.1')).not.toBe('127.0.0.1')
    expect(peerAddressOf(sourceAddressFor(undefined))).not.toMatch(/^127\./)
    expect(peerAddressOf('127.0.0.1')).toBe('127.0.0.1')
  })
})
