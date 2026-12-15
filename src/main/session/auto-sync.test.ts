import { describe, expect, it, vi } from 'vitest'
import { AutoSync, type AutoSyncDeps } from './auto-sync'

describe('AutoSync', () => {
  it('checks mods and world on events without scheduling periodic requests', async () => {
    const prepare = vi.fn(async () => undefined)
    const publish = vi.fn()
    const inspect = vi.fn(async () => ({ facts: { hasLocalWorld: true }, worldBytes: 1 }))
    const readCheckIntervalMs = vi.fn(async () => 60_000)
    const sync = new AutoSync({
      prepare,
      publish,
      isEnabled: async () => false,
      readCheckIntervalMs,
      isWorldOpen: async () => false,
      lease: { findRemoteHost: async () => undefined, releaseLeftoverUploadLock: async () => undefined },
      worldSync: { inspect, reconcile: async () => undefined, hasUnsentChanges: async () => false }
    } as unknown as AutoSyncDeps)
    sync.start()
    await vi.waitFor(() => expect(publish).toHaveBeenCalledWith(expect.objectContaining({ phase: 'up-to-date' })))
    sync.wake()
    sync.wake()
    await vi.waitFor(() => expect(inspect).toHaveBeenCalledTimes(2))
    sync.stop()
    expect(prepare).toHaveBeenCalledTimes(2)
    expect(readCheckIntervalMs).not.toHaveBeenCalled()
  })
})
