import { expect, it, vi } from 'vitest'
import type { GroupSettings } from '../../shared/contract'
import { DEFAULT_SERVER_OPTIONS } from '../../shared/initial-states'
import { createGroup } from './create-group'
import { readGroupSettings, writeGroupSettings } from './group-settings'

vi.mock('../github/repo-summary', () => ({
  fetchRepoSummary: async () => ({ owner: 'ana', name: 'servidor', isPrivate: true, isAdmin: true })
}))
vi.mock('../github/git-data', () => ({ readBranchHead: async () => 'lock' }))
vi.mock('../session/host-lease', () => ({ assertNoActiveHost: async () => undefined }))
vi.mock('./group-settings', async (original) => ({
  ...await original<typeof import('./group-settings')>(),
  readGroupSettings: vi.fn(),
  writeGroupSettings: vi.fn(async () => 'commit')
}))

const settings = { minecraftVersion: '1.20.1', radminNetwork: 'servidor', radminPassword: 'teste' }
const custom = { ...DEFAULT_SERVER_OPTIONS, viewDistance: 12, simulationDistance: 8, isLanSimulationAdaptive: true }

it.each([
  [undefined, { ...DEFAULT_SERVER_OPTIONS, viewDistance: 10, simulationDistance: 10 }],
  [settings, undefined],
  [{ ...settings, minecraftVersion: '1.19.4', isOnlineMode: false, serverOptions: custom }, custom]
] as const)('sets default distances only for a fresh group (%j)', async (previous, expected) => {
  vi.mocked(readGroupSettings).mockResolvedValueOnce(previous)
  const repo = { mode: 'existing', repo: { owner: 'ana', name: 'servidor' } } as const
  await createGroup({ ...settings, repo, storage: 'github' }, 'ana', { token: 'teste', onUnauthorized: vi.fn() })
  const saved = vi.mocked(writeGroupSettings).mock.lastCall![1]
  const group = JSON.parse(saved.toString()) as GroupSettings
  expect(group.serverOptions).toEqual(expected)
  if (previous) expect(group).toMatchObject(previous)
})
