import { describe, expect, it } from 'vitest'
import { isLockStale, LOCK_STALE_AFTER_MS } from './host-lock'

const lockAt = (heartbeatAt: string) => ({ playerName: 'Steve', radminIp: '26.0.0.1', heartbeatAt })

describe('isLockStale', () => {
  const now = new Date('2026-01-01T12:00:00Z')

  it('keeps a recent heartbeat', () => {
    expect(isLockStale(lockAt(new Date(now.getTime() - LOCK_STALE_AFTER_MS).toISOString()), now)).toBe(false)
  })

  it('expires an old or unreadable heartbeat', () => {
    expect(isLockStale(lockAt(new Date(now.getTime() - LOCK_STALE_AFTER_MS - 1).toISOString()), now)).toBe(true)
    expect(isLockStale(lockAt('quebrado'), now)).toBe(true)
  })
})
