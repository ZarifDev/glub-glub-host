import { describe, expect, it, vi } from 'vitest'
import { AutoSync, type AutoSyncDeps } from './auto-sync'

describe('AutoSync', () => {
  it('still gets the mods with sync switched off', async () => {
    const prepare = vi.fn(async () => undefined)
    const publish = vi.fn()
    const sync = new AutoSync({
      prepare,
      publish,
      isEnabled: async () => false,
      readCheckIntervalMs: async () => 60_000,
      worldSync: { hasUnsentChanges: async () => false }
    } as unknown as AutoSyncDeps)
    sync.start()
    await vi.waitFor(() => expect(publish).toHaveBeenCalledWith({ phase: 'disabled' }))
    sync.stop()
    expect(prepare).toHaveBeenCalledOnce()
  })
})
