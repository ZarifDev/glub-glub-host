import { describe, expect, it } from 'vitest'
import { parsePeerList } from './peer-list'

const entry = (ipv4: string, hostname: string, cost: string) => ({
  cidr: `${ipv4}/16`,
  ipv4,
  hostname,
  cost,
  lat_ms: '0.32',
  loss_rate: '0.0%',
  tunnel_proto: 'tcp',
  nat_type: 'Unknown',
  id: '4107745383',
  version: '2.6.4-8428a89d'
})

describe('parsePeerList', () => {
  it('reads every peer and marks this PC', () => {
    const output = JSON.stringify([entry('10.126.200.3', 'bia', 'Local'), entry('10.126.1.2', 'ana', 'p2p'), entry('10.126.9.9', 'caio', 'relay(2)')])
    expect(parsePeerList(output)).toEqual([
      { ipv4: '10.126.200.3', hostname: 'bia', isLocal: true },
      { ipv4: '10.126.1.2', hostname: 'ana', isLocal: false },
      { ipv4: '10.126.9.9', hostname: 'caio', isLocal: false }
    ])
  })

  it('leaves out entries without an address', () => {
    expect(parsePeerList(JSON.stringify([entry('', 'publico', 'relay(1)'), { hostname: 'sem-ip' }]))).toEqual([])
  })

  it('rejects output that is not a list', () => {
    expect(() => parsePeerList('{"error":"x"}')).toThrow()
  })
})
