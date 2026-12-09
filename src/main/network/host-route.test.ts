import { describe, expect, it, vi } from 'vitest'
import type { HostLock } from '../../shared/contract'
import { openRouteToHost } from './host-route'

const lock = (fields: Partial<HostLock>): HostLock => ({
  login: 'ana',
  playerName: 'Ana',
  radminIp: '26.0.0.1',
  heartbeatAt: '2026-12-09T00:00:00Z',
  hasUnsentWorld: false,
  ...fields
})

describe('openRouteToHost', () => {
  it('forwards the fixed local port to an EasyTier host', () => {
    const network = { forwardTo: vi.fn() }
    const route = openRouteToHost(lock({ radminIp: '10.126.1.2', serverIp: '10.126.1.2', network: 'easytier' }), network)
    expect(network.forwardTo).toHaveBeenCalledWith('10.126.1.2')
    expect(route).toEqual({ host: '127.0.0.1', port: 25570, joinAddress: 'localhost:25570' })
  })

  it('has no route to an EasyTier host from outside its network', () => {
    expect(openRouteToHost(lock({ serverIp: '10.126.1.2', network: 'easytier' }), undefined)).toBeUndefined()
  })

  it('reaches a Radmin host directly, also on locks from older versions', () => {
    const network = { forwardTo: vi.fn() }
    expect(openRouteToHost(lock({}), network)).toEqual({ host: '26.0.0.1', port: 25565, joinAddress: '26.0.0.1' })
    expect(network.forwardTo).not.toHaveBeenCalled()
  })
})
