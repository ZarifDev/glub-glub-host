import { expect, it, vi } from 'vitest'
import { DEFAULT_SERVER_OPTIONS } from '../../shared/initial-states'
import { createGroup } from './create-group'
import { writeGroupSettings } from './group-settings'

const deleteGroup = vi.hoisted(() => vi.fn(async () => true))
vi.mock('../group-storage/open-group-storage', () => ({
  openGroupAccess: () => ({ deleteGroup }),
  createGroupRepo: async (name: string, owner: string) => ({ owner, name }),
  openGroupStorage: () => ({}),
  prepareLock: async () => undefined
}))
vi.mock('./group-settings', async (original) => ({ ...await original<typeof import('./group-settings')>(), writeGroupSettings: vi.fn(async () => 'commit') }))

it('is born with everything chosen before it existed', async () => {
  const chosen = {
    minecraftVersion: '1.19.4',
    isOnlineMode: false,
    serverOptions: { ...DEFAULT_SERVER_OPTIONS, viewDistance: 12, areDistancesChosen: true, isAutoSwitchEnabled: false },
    radminNetwork: 'servidor-2345',
    radminPassword: 'teste'
  }
  const group = await createGroup({ ...chosen, storage: 'github', name: 'servidor', invitedLogins: ['bia'], mods: [], isVersionOfPack: false }, 'ana', { token: 'teste', onUnauthorized: vi.fn() })
  expect(group).toEqual({ owner: 'ana', name: 'servidor', radminNetwork: 'servidor-2345', radminPassword: 'teste' })
  expect(JSON.parse(String(vi.mocked(writeGroupSettings).mock.lastCall![1]))).toEqual(chosen)
  expect(deleteGroup).not.toHaveBeenCalled()

  // Cut halfway, nothing is left behind, and what went wrong is what is told.
  vi.mocked(writeGroupSettings).mockRejectedValueOnce(new Error('sem internet'))
  await expect(createGroup({ ...chosen, storage: 'github', name: 'servidor', invitedLogins: [], mods: [], isVersionOfPack: false }, 'ana', { token: 'teste', onUnauthorized: vi.fn() })).rejects.toThrow('sem internet')
  expect(deleteGroup).toHaveBeenCalledOnce()
})
