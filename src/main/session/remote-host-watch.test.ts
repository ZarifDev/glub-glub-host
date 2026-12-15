import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HostLock } from '../../shared/contract'
import { RemoteHostWatch, type RemoteHostView } from './remote-host-watch'

const ping = vi.hoisted(() => vi.fn())
vi.mock('./minecraft/server-list-ping', () => ({ fetchOnlinePlayers: ping }))

const STATUS_INTERVAL_MS = 5_000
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

  it('detects a new host and updates players between full route checks', async () => {
    const findRemoteHost = vi.fn().mockResolvedValueOnce(undefined).mockResolvedValue(lock)
    watch = new RemoteHostWatch({ lease: { findRemoteHost }, onChange: (view) => views.push(view) })
    ping.mockResolvedValueOnce([]).mockResolvedValue(['Ana'])
    watch.start()
    await vi.advanceTimersByTimeAsync(STATUS_INTERVAL_MS)
    expect(lastView()?.address).toBe(lock.radminIp)
    await vi.advanceTimersByTimeAsync(STATUS_INTERVAL_MS)
    expect(lastView().players).toEqual(['Ana'])
    expect(findRemoteHost).toHaveBeenCalledTimes(2)
  })

  it('reports an unavailable lookup and clears it when the next read succeeds', async () => {
    const findRemoteHost = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
    const onLookupFailure = vi.fn()
    watch = new RemoteHostWatch({ lease: { findRemoteHost }, onChange: (view) => views.push(view), onLookupFailure })
    watch.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(onLookupFailure).toHaveBeenCalledOnce()
    expect(views).toEqual([])
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
    expect(views).toEqual([undefined])
  })

  it('ignores a delayed player list after the host leaves', async () => {
    const findRemoteHost = vi.fn().mockResolvedValueOnce(lock).mockResolvedValue(undefined)
    watch = new RemoteHostWatch({ lease: { findRemoteHost }, onChange: (view) => views.push(view) })
    ping.mockResolvedValueOnce([]).mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve(['Ana']), POLL_INTERVAL_MS)))
    watch.start()
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
    expect(ping).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(STATUS_INTERVAL_MS)
    expect(lastView()).toBeUndefined()
  })

  it('discards a lock read before a pause and checks again on resume', async () => {
    const findRemoteHost = vi.fn().mockResolvedValue(undefined)
    findRemoteHost.mockResolvedValueOnce(lock)
    watch = new RemoteHostWatch({ lease: { findRemoteHost }, onChange: (view) => views.push(view) })
    watch.start()
    watch.stop()
    watch.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(views).toEqual([undefined])
    expect(ping).not.toHaveBeenCalled()
  })

  it('checks only the selected bridge between route checks', async () => {
    const port = 25570
    watch = new RemoteHostWatch({
      lease: { findRemoteHost: async () => lock },
      onChange: (view) => views.push(view),
      openBridge: async () => ({ port, close: () => undefined, isCarryingGame: () => false })
    })
    ping.mockResolvedValue([])
    watch.start()
    await vi.advanceTimersByTimeAsync(0)
    ping.mockClear()
    ping.mockResolvedValue(['Ana'])
    await vi.advanceTimersByTimeAsync(STATUS_INTERVAL_MS)
    expect(ping.mock.calls).toEqual([['127.0.0.1', port]])
    expect(lastView().players).toEqual(['Ana'])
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
    expect(lastView().address).toBe('localhost:25570')
    isHostOld = true
    await pollFor(0.3)
    expect(lastView().address).toBe(lock.radminIp)
  })

  it('shows a host that has not answered yet as starting, not as lost', async () => {
    const opening = { ...lock, startedAt: new Date().toISOString() }
    watch = new RemoteHostWatch({ lease: { findRemoteHost: async () => opening }, onChange: (view) => views.push(view) })
    ping.mockRejectedValue(new Error('refused'))
    watch.start()
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3)
    expect(lastView()).toMatchObject({ isReachable: true, isStarting: true })
  })

  it('does not restart the boot grace when selecting an old unresponsive host', async () => {
    const old = { ...lock, startedAt: new Date(Date.now() - 20 * MS_PER_MINUTE).toISOString() }
    watch = new RemoteHostWatch({ lease: { findRemoteHost: async () => old }, onChange: (view) => views.push(view) })
    ping.mockRejectedValue(new Error('timeout'))
    watch.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(views).toHaveLength(1)
    expect(lastView()).toMatchObject({ isReachable: false, isStarting: false })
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
    current = { ...lock, startedAt: new Date().toISOString() }
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 2)
    expect(lastView()).toMatchObject({ isReachable: true, isStarting: true })
  })

  it('gives up on a host that never answers once the start-up time is over', async () => {
    const opening = { ...lock, startedAt: new Date().toISOString() }
    watch = new RemoteHostWatch({ lease: { findRemoteHost: async () => opening }, onChange: (view) => views.push(view) })
    ping.mockRejectedValue(new Error('refused'))
    watch.start()
    await pollFor(16)
    expect(lastView()).toMatchObject({ isReachable: false, isStarting: false })
  })
})
