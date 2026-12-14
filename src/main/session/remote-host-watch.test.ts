import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HostLock } from '../../shared/contract'
import { RemoteHostWatch, type RemoteHostView } from './remote-host-watch'

const ping = vi.hoisted(() => vi.fn())
vi.mock('./minecraft/server-list-ping', () => ({ fetchOnlinePlayers: ping }))

const POLL_INTERVAL_MS = 15_000
const MS_PER_MINUTE = 60_000
const lock: HostLock = { login: 'ana', playerName: 'Ana', radminIp: '26.0.0.1', heartbeatAt: '', hasUnsentWorld: false }

describe('RemoteHostWatch', () => {
  let views: (RemoteHostView | undefined)[]
  let watch: RemoteHostWatch
  const lastView = () => views[views.length - 1]!
  const pollFor = (minutes: number) => vi.advanceTimersByTimeAsync(minutes * MS_PER_MINUTE + 1)

  beforeEach(() => {
    vi.useFakeTimers()
    views = []
    watch = new RemoteHostWatch({ lease: { findRemoteHost: async () => lock }, onChange: (view) => views.push(view) })
  })

  afterEach(() => {
    watch.stop()
    vi.useRealTimers()
    ping.mockReset()
  })

  it('joins by the relay only when the direct route is bad', async () => {
    watch = new RemoteHostWatch({ lease: { findRemoteHost: async () => ({ ...lock, relayAddress: 'ana.e4mc.link' }) }, onChange: (view) => views.push(view) })
    let radminDelayMs = 0
    ping.mockImplementation((address: string) => new Promise((resolve) => setTimeout(() => resolve([]), address === lock.radminIp ? radminDelayMs : 100)))
    watch.start()
    await pollFor(0.1)
    expect(lastView().address).toBe(lock.radminIp)
    radminDelayMs = 900
    await pollFor(0.5)
    expect(lastView().address).toBe('ana.e4mc.link')
  })

  it('joins through the bridge when the host answers there, and directly when it does not', async () => {
    watch = new RemoteHostWatch({
      lease: { findRemoteHost: async () => lock },
      onChange: (view) => views.push(view),
      openBridge: async () => ({ port: 25570, close: () => undefined, isCarryingGame: () => false })
    })
    let isHostOld = false
    ping.mockImplementation(async (address: string) => {
      if (isHostOld && address === '127.0.0.1') throw new Error('refused')
      return []
    })
    watch.start()
    await pollFor(0.1)
    expect(lastView().address).toBe('127.0.0.1:25570')
    isHostOld = true
    await pollFor(0.3)
    expect(lastView().address).toBe(lock.radminIp)
  })

  it('shows a host that has not answered yet as starting, not as lost', async () => {
    ping.mockRejectedValue(new Error('refused'))
    watch.start()
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3)
    expect(lastView()).toMatchObject({ isReachable: true, isStarting: true })
  })

  it('calls a host lost when it stops answering after having answered', async () => {
    ping.mockResolvedValueOnce(['Ana']).mockRejectedValue(new Error('timeout'))
    watch.start()
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3)
    expect(lastView()).toMatchObject({ isReachable: false, isStarting: false })
  })

  it('treats a host that opens its server again as starting', async () => {
    let current = lock
    watch.stop()
    watch = new RemoteHostWatch({ lease: { findRemoteHost: async () => current }, onChange: (view) => views.push(view) })
    ping.mockResolvedValueOnce(['Ana']).mockRejectedValue(new Error('refused'))
    watch.start()
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3)
    expect(lastView()).toMatchObject({ isReachable: false })
    current = { ...lock, startedAt: 'later' }
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 2)
    expect(lastView()).toMatchObject({ isReachable: true, isStarting: true })
  })

  it('gives up on a host that never answers once the start-up time is over', async () => {
    ping.mockRejectedValue(new Error('refused'))
    watch.start()
    await pollFor(16)
    expect(lastView()).toMatchObject({ isReachable: false, isStarting: false })
  })
})
