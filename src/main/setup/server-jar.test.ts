import { describe, expect, it, vi } from 'vitest'
import type { GroupSettings } from '../../shared/contract'
import { ensureRuntime } from './server-jar'

const addRelayMod = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('./relay-mod', () => ({ addRelayMod }))
vi.mock('../app/app-paths', () => ({ getRuntimeDir: () => 'runtime' }))
vi.mock('./java-runtime', () => ({ ensureJava: async () => 'java' }))
vi.mock('../mods/install-mods', () => ({ copyModsToServer: async () => undefined }))
vi.mock('../mods/mod-loader', () => ({ ensureServerLoader: async () => [] }))
vi.mock('../storage/stored-file', () => ({ readJsonIfExists: async () => ({ javaMajorVersion: 17 }), writeJsonAtomic: async () => undefined }))

const open = (isAutoSwitchEnabled?: boolean) =>
  ensureRuntime(
    { minecraftVersion: '1.20.1', mods: { loader: 'forge', files: [] }, serverOptions: { isAutoSwitchEnabled } } as unknown as GroupSettings,
    'servidor',
    () => undefined,
    new AbortController().signal
  )

describe('the automatic switching setting', () => {
  it('adds the relay mod unless the group turned it off', async () => {
    await open(false)
    expect(addRelayMod).not.toHaveBeenCalled()
    await open(undefined)
    await open(true)
    expect(addRelayMod).toHaveBeenCalledTimes(2)
  })
})
