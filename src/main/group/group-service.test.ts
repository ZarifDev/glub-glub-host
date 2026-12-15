import { describe, expect, it, vi } from 'vitest'
import type { Group, LocalProfile } from '../../shared/contract'
import { DEFAULT_SETTINGS, EMPTY_PROFILE } from '../../shared/initial-states'
import { listMembers } from './collaborators'
import { GroupService, type GroupServiceDeps } from './group-service'

vi.mock('./collaborators', () => ({ listMembers: vi.fn() }))

const group = (name: string, radminNetwork: string): Group => ({ owner: 'dono', name, radminNetwork, radminPassword: 'senha' })

const EXISTING_MEMBER = { login: 'amigo', isOwner: false, isOperator: false } as const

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
    beacon: { onlinePlayerNames: () => new Map([['amigo', 'Amigo']]) },
    loadCredentials: async () => ({ token: 'token' }),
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

  it('removes it anyway when asked again', async () => {
    const { service, groupNames } = setUp([group('mundo', 'rede')], false)
    await expect(service.leaveGroup()).rejects.toThrow('Radmin')
    await service.leaveGroup()
    expect(groupNames()).toEqual([])
  })
})

describe('listing members', () => {
  const members = [{ login: 'dono', isOwner: true, isOperator: false }, EXISTING_MEMBER]
  const onlineLogins = (list: { login: string; isOnline: boolean }[]) => list.filter((member) => member.isOnline).map((member) => member.login)

  it('counts the account as online in the active group', async () => {
    vi.mocked(listMembers).mockResolvedValue(members)
    const { service } = setUp([group('mundo', 'rede'), group('outro', 'rede')], true)
    expect(onlineLogins(await service.listMembers())).toEqual(['dono', 'amigo'])
  })

  it('does not count the account as online in another saved group', async () => {
    vi.mocked(listMembers).mockResolvedValue(members)
    const { service } = setUp([group('mundo', 'rede'), group('outro', 'rede')], true)
    expect(onlineLogins(await service.listMembers({ owner: 'dono', name: 'outro' }))).toEqual(['amigo'])
  })

  it('refuses a repo that is not saved', async () => {
    const { service } = setUp([group('mundo', 'rede')], true)
    await expect(service.listMembers({ owner: 'dono', name: 'desconhecido' })).rejects.toThrow('Grupo')
  })
})
