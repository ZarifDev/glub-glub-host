import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HostLock } from '../../shared/contract'
import { GitHubStorage } from '../github/github-storage'
import { HostLease, isLockHeld, LOCK_STALE_AFTER_MS, UNSENT_WORLD_GRACE_MS } from './host-lease'

const githubNow = new Date('2026-01-01T12:00:00Z')
const credentials = { token: 't', onUnauthorized: () => undefined }

const lockAt = (heartbeatAt: Date, hasUnsentWorld = false): HostLock => ({
  login: 'ana',
  playerName: 'Ana',
  radminIp: '26.0.0.1',
  heartbeatAt: heartbeatAt.toISOString(),
  hasUnsentWorld
})

const ago = (ms: number): Date => new Date(githubNow.getTime() - ms)

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('isLockHeld', () => {
  it('expires an old heartbeat, giving an owed world longer', () => {
    expect(isLockHeld(lockAt(ago(LOCK_STALE_AFTER_MS)), githubNow)).toBe(true)
    expect(isLockHeld(lockAt(ago(LOCK_STALE_AFTER_MS + 1)), githubNow)).toBe(false)
    expect(isLockHeld(lockAt(ago(UNSENT_WORLD_GRACE_MS), true), githubNow)).toBe(true)
    expect(isLockHeld(lockAt(ago(UNSENT_WORLD_GRACE_MS + 1), true), githubNow)).toBe(false)
  })
})

describe('HostLease', () => {
  it('never sends a close request to a later session of the same player', async () => {
    const lock = { ...lockAt(githubNow), acceptsClose: true, startedAt: githubNow.toISOString() }
    const content = Buffer.from(JSON.stringify(lock)).toString('base64')
    const request = vi.fn(async () => new Response(JSON.stringify({ sha: 'abc', content })))
    vi.stubGlobal('fetch', request)
    const lease = new HostLease({
      storage: new GitHubStorage({ owner: 'amigos', name: 'mundo' }, credentials),
      login: 'bia',
      isServing: async () => false
    })
    await expect(lease.requestClose({ login: lock.login, startedAt: ago(LOCK_STALE_AFTER_MS).toISOString() })).rejects.toThrow('Pedido')
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('judges staleness by the GitHub clock, not the local one', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(githubNow.getTime() + 60 * 60_000))
    const content = Buffer.from(JSON.stringify(lockAt(ago(60_000)))).toString('base64')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ sha: 'abc', content }), { headers: { date: githubNow.toUTCString() } }))
    )
    const lease = new HostLease({
      storage: new GitHubStorage({ owner: 'amigos', name: 'mundo' }, credentials),
      login: 'bia',
      isServing: async () => false
    })
    expect(await lease.findRemoteHost()).toMatchObject({ login: 'ana' })
  })
})
