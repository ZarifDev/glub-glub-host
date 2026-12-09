import { describe, expect, it } from 'vitest'
import { virtualAddressFor } from './virtual-ip'

const ADDRESS_PATTERN = /^10\.126\.(\d+)\.(\d+)\/16$/

describe('virtualAddressFor', () => {
  it('is the same for an account on a PC every time, whatever the case', () => {
    expect(virtualAddressFor('Ana', 'PC-SALA')).toBe(virtualAddressFor('ana', 'pc-sala'))
  })

  it('differs between PCs of the same account', () => {
    expect(virtualAddressFor('ana', 'pc-sala')).not.toBe(virtualAddressFor('ana', 'notebook'))
  })

  it('never lands on the network or broadcast address', () => {
    for (let index = 0; index < 2_000; index++) {
      const [, third, fourth] = ADDRESS_PATTERN.exec(virtualAddressFor(`membro${index}`, 'pc')) ?? []
      const host = Number(third) * 256 + Number(fourth)
      expect(host).toBeGreaterThan(0)
      expect(host).toBeLessThan(65_535)
    }
  })
})
