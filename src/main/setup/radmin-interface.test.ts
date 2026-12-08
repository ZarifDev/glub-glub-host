import { describe, expect, it } from 'vitest'
import type { NetworkInterfaceInfo } from 'node:os'
import { pickRadminIp, type NetworkInterfaces } from './radmin-interface'

const address = (ip: string, family: 'IPv4' | 'IPv6' = 'IPv4') =>
  ({ address: ip, family, internal: false }) as NetworkInterfaceInfo

describe('pickRadminIp', () => {
  it('retorna o IPv4 26.x da interface Radmin', () => {
    const interfaces: NetworkInterfaces = {
      'Ethernet': [address('192.168.0.10')],
      'Radmin VPN': [address('fe80::1', 'IPv6'), address('26.12.34.56')]
    }
    expect(pickRadminIp(interfaces)).toBe('26.12.34.56')
  })

  it('ignora interfaces que não são do Radmin, mesmo com 26.x', () => {
    expect(pickRadminIp({ Ethernet: [address('26.1.1.1')] })).toBeUndefined()
  })

  it('retorna undefined se a interface Radmin não tem 26.x', () => {
    expect(pickRadminIp({ 'Radmin VPN': [address('169.254.1.1')] })).toBeUndefined()
  })
})
