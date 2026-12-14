import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HostLock } from '../../shared/contract'
import { RouteChooser } from './route-choice'

const ping = vi.hoisted(() => vi.fn())
vi.mock('./minecraft/server-list-ping', () => ({ fetchOnlinePlayers: ping }))

const RADMIN = '26.0.0.1'
const RELAY = 'mundo.e4mc.link'
const lock: HostLock = { login: 'ana', playerName: 'ana', radminIp: RADMIN, relayAddress: RELAY, heartbeatAt: '', hasUnsentWorld: false }

/** Each route answers after its delay in milliseconds, or not at all when it has none. */
function network(delays: { radmin?: number; relay?: number }): void {
  ping.mockImplementation((address: string) => {
    const delayMs = address === RADMIN ? delays.radmin : delays.relay
    if (delayMs === undefined) return Promise.reject(new Error('timeout'))
    return new Promise((resolve) => setTimeout(() => resolve([]), delayMs))
  })
}

async function addressOf(routes: RouteChooser, delays: { radmin?: number; relay?: number }): Promise<string> {
  network(delays)
  const found = routes.find(lock)
  found.catch(() => undefined)
  await vi.runAllTimersAsync()
  return (await found).address
}

describe('RouteChooser', () => {
  afterEach(() => vi.useRealTimers())

  it('follows the network through an evening without flapping', async () => {
    vi.useFakeTimers()
    const routes = new RouteChooser()
    const evening: [{ radmin?: number; relay?: number }, string][] = [
      [{ radmin: 40, relay: 90 }, RADMIN],
      [{ radmin: 900, relay: 90 }, RADMIN], // one spike
      [{ radmin: 40, relay: 90 }, RADMIN],
      [{ relay: 90 }, RELAY], // Radmin drops
      [{ radmin: 40, relay: 90 }, RELAY], // answers once, not trusted yet
      [{ relay: 90 }, RELAY],
      [{ radmin: 40, relay: 90 }, RELAY],
      [{ radmin: 40, relay: 90 }, RADMIN], // holds, so it is back
      [{ radmin: 600, relay: 90 }, RADMIN],
      [{ radmin: 600, relay: 90 }, RADMIN],
      [{ radmin: 600, relay: 90 }, RELAY], // stays slow
      [{ radmin: 600 }, RADMIN], // relay drops
    ]
    for (const [delays, expected] of evening) {
      expect(await addressOf(routes, delays), JSON.stringify(delays)).toBe(expected)
    }
    await expect(addressOf(routes, {})).rejects.toThrow()
  })

  it('stays on Radmin when the relay gains too little or Radmin is good enough', async () => {
    vi.useFakeTimers()
    expect(await addressOf(new RouteChooser(), { radmin: 200, relay: 180 })).toBe(RADMIN)
    expect(await addressOf(new RouteChooser(), { radmin: 100, relay: 20 })).toBe(RADMIN)
  })
})
