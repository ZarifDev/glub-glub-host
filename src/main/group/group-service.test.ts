import { describe, expect, it, vi } from 'vitest'
import type { Group, LocalProfile } from '../../shared/contract'
import { DEFAULT_SETTINGS, EMPTY_PROFILE } from '../../shared/initial-states'
import { GroupService, type GroupServiceDeps } from './group-service'

const group = (name: string, radminNetwork: string): Group => ({ owner: 'dono', name, radminNetwork, radminPassword: 'senha' })

function setUp(groups: Group[], hasLeft: boolean) {
  let profile: LocalProfile = {
    ...EMPTY_PROFILE,
    settings: DEFAULT_SETTINGS,
    account: { login: 'dono' } as LocalProfile['account'],
    groups,
    activeGroup: groups[0]
  }
  const leave = vi.fn(async () => hasLeft)
  const service = new GroupService({
    profiles: {
      load: async () => profile,
      update: async (change: (current: LocalProfile) => LocalProfile) => (profile = change(profile))
    },
    radmin: { leave },
    isSessionActive: () => false,
    hasUnsentWorld: async () => false
  } as unknown as GroupServiceDeps)
  return { service, leave, groupNames: () => profile.groups.map((known) => known.name) }
}

describe('leaving a group', () => {
  it('deletes the network the owner no longer uses', async () => {
    const { service, leave, groupNames } = setUp([group('mundo', 'rede')], true)
    await service.leaveGroup()
    expect(leave).toHaveBeenCalledWith(expect.objectContaining({ radminNetwork: 'rede' }), true)
    expect(groupNames()).toEqual([])
  })

  it('keeps a network another group uses', async () => {
    const { service, leave, groupNames } = setUp([group('mundo', 'rede'), group('outro', 'rede')], true)
    await service.leaveGroup()
    expect(leave).not.toHaveBeenCalled()
    expect(groupNames()).toEqual(['outro'])
  })

  it('keeps the group when Radmin could not be left', async () => {
    const { service, groupNames } = setUp([group('mundo', 'rede')], false)
    await expect(service.leaveGroup()).rejects.toThrow('Radmin')
    expect(groupNames()).toEqual(['mundo'])
  })
})
