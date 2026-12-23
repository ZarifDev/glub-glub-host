import { mkdir, mkdtemp, rename, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { zipFolders } from '../mods/pack-archive'
import { hashFile } from '../setup/download-file'
import type { Group, LocalProfile, ModFile, ModPack } from '../../shared/contract'
import { DEFAULT_SETTINGS, EMPTY_PROFILE } from '../../shared/initial-states'
import { NO_SERVER_ADDRESS } from '../../shared/host-lock'
import { listMembers } from './collaborators'
import { createGroupLease, HostLease, readLock, isHostActive } from '../session/host-lease'
import { fetchOnlinePlayers } from '../session/minecraft/server-list-ping'
import { GitHubStorage } from '../github/github-storage'
import { fetchRepoSummary } from '../github/repo-summary'
import { RecoverableError } from '../../shared/describe-error'
import { readGroupSettings, requireGroupSettings, updateGroupSettings } from './group-settings'
import { GroupService, type GroupServiceDeps } from './group-service'

vi.mock('./collaborators', () => ({ listMembers: vi.fn() }))
vi.mock('../session/host-lease', async (importOriginal) => ({
  ...await importOriginal<typeof import('../session/host-lease')>(),
  createGroupLease: vi.fn(),
  readLock: vi.fn(),
  isHostActive: vi.fn(async () => false)
}))
vi.mock('../github/repo-summary', () => ({ fetchRepoSummary: vi.fn() }))
vi.mock('../session/minecraft/server-list-ping', () => ({ fetchOnlinePlayers: vi.fn() }))
vi.mock('./group-settings', () => ({ readGroupSettings: vi.fn(async () => undefined), requireGroupSettings: vi.fn(), updateGroupSettings: vi.fn() }))
vi.mock('./player-profiles', () => ({ readPlayerProfile: vi.fn(async () => undefined) }))

const group = (name: string, radminNetwork: string): Group => ({ owner: 'dono', name, radminNetwork, radminPassword: 'senha' })

const EXISTING_MEMBER = { login: 'amigo', isOwner: false, isOperator: false } as const
const CREDENTIALS = { token: 'token', onUnauthorized: () => undefined }

let installedMods = ''

function setUp(groups: Group[]) {
  let profile: LocalProfile = {
    ...EMPTY_PROFILE,
    settings: DEFAULT_SETTINGS,
    account: { login: 'dono' } as LocalProfile['account'],
    groups,
    activeGroup: groups[0]
  }
  const publishModUpload = vi.fn()
  const publishGroupInfoChanged = vi.fn()
  const leave = vi.fn(async () => true)
  const join = vi.fn(async (_network: { radminNetwork: string }) => true)
  const isGroupInUse = vi.fn(() => false)
  const hasUnsentWorld = vi.fn(async () => false)
  const service = new GroupService({
    installedModsDirOf: () => installedMods,
    readLastServerMods: async () => ['do-pacote.jar', 'biblioteca.jar'],
    publishModsProgress: () => undefined,
    publishGroupInfoChanged,
    profiles: {
      load: async () => profile,
      update: async (change: (current: LocalProfile) => LocalProfile) => (profile = change(profile))
    },
    radmin: { leave, join },
    beacon: { onlinePlayerNames: () => new Map([['amigo', 'Amigo']]) },
    loadCredentials: async () => CREDENTIALS,
    isSessionActive: () => false,
    isGroupInUse,
    observeRemoteActivity: vi.fn(() => vi.fn()),
    hasUnsentWorld,
    publishModUpload,
    publishJoinState: vi.fn()
  } as unknown as GroupServiceDeps)
  return { service, publishGroupInfoChanged, publishModUpload, leave, join, isGroupInUse, hasUnsentWorld, active: () => profile.activeGroup, groupNames: () => profile.groups.map((known) => known.name),
    networks: () => profile.groups.map((known) => known.radminNetwork),
    saveGroupsAgain: () => { profile = { ...profile, groups: profile.groups.map((known) => ({ ...known, hasMods: true })) } } }
}

describe('group activity', () => {
  it('reads hosting and upload status from the group outside the selection', async () => {
    const selected = group('selecionado', 'rede')
    const other = group('outro', 'rede')
    const { service, active } = setUp([selected, other])
    const lock = {
      login: 'amigo',
      playerName: 'Amigo',
      radminIp: '26.1.2.3',
      heartbeatAt: new Date().toISOString(),
      hasUnsentWorld: true
    }
    const storage = new GitHubStorage(other, CREDENTIALS)
    const lease = new HostLease({ storage, login: 'dono', isServing: async () => false })
    const findRemoteHost = vi.spyOn(lease, 'findRemoteHost')
      .mockResolvedValueOnce(lock)
      .mockResolvedValueOnce(lock)
      .mockResolvedValueOnce({ ...lock, radminIp: NO_SERVER_ADDRESS })
      .mockResolvedValueOnce(undefined)
    vi.mocked(createGroupLease).mockReturnValue(lease)
    vi.mocked(fetchOnlinePlayers).mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('timeout'))

    await expect(Promise.all([service.overview.getGroupActivity(other), service.overview.getGroupActivity(other)])).resolves.toEqual(['open', 'open'])
    expect(findRemoteHost).toHaveBeenCalledOnce()
    await expect(service.overview.getGroupActivity(other)).resolves.toBe('unreachable')
    await expect(service.overview.getGroupActivity(other)).resolves.toBe('transferring')
    await expect(service.overview.getGroupActivity(other)).resolves.toBe('closed')
    expect(createGroupLease).toHaveBeenLastCalledWith(storage, 'dono')
    expect(active()).toBe(selected)
  })
})

describe('the network of a group', () => {
  const taken = group('drive', 'google')
  const refuseGoogle = async ({ radminNetwork }: { radminNetwork: string }) => {
    if (radminNetwork === 'google') throw new RecoverableError('Este nome de rede já está em uso', 'open-radmin')
    return true
  }

  it('gets another name by itself when the one chosen belongs to someone else', async () => {
    const { service, join, networks } = setUp([taken])
    join.mockImplementation(refuseGoogle)
    const joined = await service.joinNetwork(taken)
    expect(joined?.radminNetwork).toMatch(/^google-\d{4}$/)
    expect(networks()).toEqual([joined?.radminNetwork])
    expect(updateGroupSettings).toHaveBeenLastCalledWith(taken, { radminNetwork: joined?.radminNetwork }, CREDENTIALS)
  })

  it('stays as it is when it works, when Radmin cannot be driven, or for who does not own it', async () => {
    vi.mocked(updateGroupSettings).mockClear()
    const { service, join, networks } = setUp([taken])
    expect(await service.joinNetwork(taken)).toEqual(taken)
    join.mockResolvedValue(false)
    expect(await service.joinNetwork(taken)).toBeUndefined()
    const member = { ...taken, owner: 'outro' }
    const invited = setUp([member])
    invited.join.mockImplementation(refuseGoogle)
    await expect(invited.service.joinNetwork(member)).rejects.toThrow('em uso')
    expect(invited.join).toHaveBeenCalledOnce()
    expect([...networks(), ...invited.networks()]).toEqual(['google', 'google'])
    expect(updateGroupSettings).not.toHaveBeenCalled()
  })
})

describe('leaving a group', () => {
  const target = group('offline', '')
  const other = group('modpack', 'rede')
  it('rejects destructive actions from a screen that no longer owns the selection', async () => {
    const { service, groupNames } = setUp([target, other])
    await expect(service.deleteWorld(other)).rejects.toThrow('mudou')
    await expect(service.replaceWorld(other, 'folder')).rejects.toThrow('mudou')
    await expect(service.deleteLocalBackup(other, 'old')).rejects.toThrow('mudou')
    await expect(service.removeMember(other, 'amigo')).rejects.toThrow('mudou')
    await expect(service.setOperator(other, 'amigo', false)).rejects.toThrow('mudou')
    await expect(service.updateRadmin(other, 'other', '')).rejects.toThrow('mudou')
    await expect(service.renameGroup(other, 'new')).rejects.toThrow('mudou')
    expect(groupNames()).toEqual(['offline', 'modpack'])
  })

  it('only removes the group of its owner from this PC, keeping the network', async () => {
    const { service, leave, groupNames } = setUp([target, other])
    await service.leaveGroup(target)
    expect(leave).not.toHaveBeenCalled()
    expect(groupNames()).toEqual(['modpack'])
  })

  it('takes a member out of the network, and keeps the server while still in it', async () => {
    const joined = { ...group('amigos', 'rede'), owner: 'outro' }
    const { service, leave, groupNames } = setUp([joined])
    leave.mockResolvedValueOnce(false)
    await expect(service.leaveGroup(joined)).rejects.toThrow('Radmin')
    expect(groupNames()).toEqual(['amigos'])
    await service.leaveGroup(joined)
    expect(leave).toHaveBeenLastCalledWith(joined, false)
    expect(groupNames()).toEqual([])
  })

  it('cancels a stale confirmation even if the name matches another owner', async () => {
    const { service, groupNames } = setUp([target, other])
    await expect(service.leaveGroup({ ...target, owner: 'outro' })).rejects.toThrow('mudou')
    await expect(service.leaveGroup(other)).rejects.toThrow('mudou')
    expect(groupNames()).toEqual(['offline', 'modpack'])
  })

  it('never follows a selection change while checking the host', async () => {
    const { service, groupNames, leave } = setUp([target, other])
    vi.mocked(readLock).mockImplementationOnce(async () => {
      await service.switchGroup(other)
      return undefined
    })
    await expect(service.leaveGroup(target)).rejects.toThrow('mudou')
    expect(groupNames()).toEqual(['offline', 'modpack'])
    expect(leave).not.toHaveBeenCalled()
  })

  it('blocks local play, pending saves, unreadable locks and network failures', async () => {
    const { service, groupNames, leave, isGroupInUse, hasUnsentWorld } = setUp([other])
    isGroupInUse.mockReturnValueOnce(true)
    await expect(service.leaveGroup(other)).rejects.toThrow('em uso')
    hasUnsentWorld.mockResolvedValueOnce(true)
    await expect(service.leaveGroup(other)).rejects.toThrow('pendente')
    vi.mocked(readLock).mockResolvedValueOnce({ sha: 'lock' }).mockRejectedValueOnce(new Error('offline'))
    await expect(service.leaveGroup(other)).rejects.toThrow('em uso')
    await expect(service.leaveGroup(other)).rejects.toThrow('offline')
    expect(groupNames()).toEqual(['modpack'])
    expect(leave).not.toHaveBeenCalled()
  })

  it('does not switch back on a delayed refresh', async () => {
    const { service, active } = setUp([target, other])
    vi.mocked(readGroupSettings).mockImplementationOnce(async () => {
      await service.switchGroup(other)
      return { ...target, minecraftVersion: '1.20.1', radminNetwork: 'new' }
    })
    await service.refreshGroupSettings()
    expect(active()?.name).toBe(other.name)
  })

  it('takes the new network even when the group is saved by something else meanwhile', async () => {
    const { service, networks, saveGroupsAgain } = setUp([other])
    vi.mocked(readGroupSettings).mockImplementationOnce(async () => {
      saveGroupsAgain()
      return { ...other, minecraftVersion: '1.20.1', radminNetwork: 'nova' }
    })
    await service.refreshGroupSettings()
    expect(networks()).toEqual(['nova'])
  })

  it('restores an existing private group from its settings without leaving a network', async () => {
    const { service, active, leave, groupNames } = setUp([target])
    vi.mocked(fetchRepoSummary).mockResolvedValueOnce({ ...other, isPrivate: true, canPush: true, isAdmin: true, isOrganization: false })
    vi.mocked(requireGroupSettings).mockResolvedValueOnce({ ...other, minecraftVersion: '1.20.1' })
    await service.requestJoinWithCode('dono/modpack')
    expect(active()?.name).toBe(other.name)
    expect(groupNames()).toEqual(['offline', 'modpack'])
    expect(leave).not.toHaveBeenCalled()
  })
})

describe('listing members', () => {
  const members = [{ login: 'dono', isOwner: true, isOperator: false }, EXISTING_MEMBER]
  const onlineLogins = (list: { login: string; isOnline: boolean }[]) => list.filter((member) => member.isOnline).map((member) => member.login)

  it('counts the account as online in the active group', async () => {
    vi.mocked(listMembers).mockResolvedValue(members)
    const { service } = setUp([group('mundo', 'rede'), group('outro', 'rede')])
    expect(onlineLogins(await service.listMembers())).toEqual(['dono', 'amigo'])
  })

  it('does not count the account as online in another saved group', async () => {
    vi.mocked(listMembers).mockResolvedValue(members)
    const { service } = setUp([group('mundo', 'rede'), group('outro', 'rede')])
    expect(onlineLogins(await service.listMembers({ owner: 'dono', name: 'outro' }))).toEqual(['amigo'])
  })

  it('refuses a repo that is not saved', async () => {
    const { service } = setUp([group('mundo', 'rede')])
    await expect(service.listMembers({ owner: 'dono', name: 'desconhecido' })).rejects.toThrow('Servidor')
  })
})

describe('manual mod uploads', () => {
  it('cancels only the current preparation and releases the group for another upload', async () => {
    const { service, publishModUpload } = setUp([group('amigos', 'rede')])
    const save = vi.fn()
    const send = () => service.mods.runModUpload(async (upload) => {
      await Promise.resolve()
      upload.commit()
      save()
    })
    const first = send()
    const [id] = publishModUpload.mock.calls[0]
    expect(service.mods.isPublishing).toBe(true)
    service.mods.cancelModUpload(id)
    await first
    expect(save).not.toHaveBeenCalled()
    expect(service.mods.isPublishing).toBe(false)
    const next = send()
    service.mods.cancelModUpload(id)
    await next
    expect(save).toHaveBeenCalledTimes(1)
    expect(publishModUpload).toHaveBeenLastCalledWith(undefined)
  })

  it('keeps a committed change and reports a real write failure', async () => {
    const { service, publishModUpload } = setUp([])
    await expect(service.mods.runModUpload(async (upload) => {
      const [id] = publishModUpload.mock.calls[0]
      upload.commit()
      service.mods.cancelModUpload(id)
      expect(upload.signal.aborted).toBe(false)
      throw new Error('write failed')
    })).rejects.toThrow('write failed')
    expect(service.mods.isPublishing).toBe(false)
  })
})

describe('mods the app put in the folder of the pack', () => {
  it('sets apart again, unasked, those an earlier update took for the pack', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'pack-'))
    await mkdir(join(folder, 'mods'))
    installedMods = join(folder, 'mods')
    const makeJar = async (id: string, needs?: string): Promise<ModFile> => {
      const path = join(installedMods, `${id}.jar`)
      await mkdir(join(folder, id, 'META-INF'), { recursive: true })
      const needed = needs ? `\n[[dependencies.${id}]]\nmodId="${needs}"\nmandatory=true\nversionRange="[1,)"\n` : ''
      await writeFile(join(folder, id, 'META-INF', 'mods.toml'), `[[mods]]\nmodId="${id}"\ndisplayName="${id}"\n${needed}`)
      await zipFolders(join(folder, id), ['META-INF'], join(folder, `${id}.zip`))
      await rename(join(folder, `${id}.zip`), path)
      return { name: `${id}.jar`, sha1: (await hashFile(path, 'sha1'))!, size: (await stat(path)).size, url: 'https://x', isClientOnly: false }
    }
    const files = [await makeJar('do-pacote'), await makeJar('do-servidor', 'biblioteca'), await makeJar('biblioteca')]
    await writeFile(join(folder, 'glub-glub-copied.json'), JSON.stringify(['do-servidor.jar', 'biblioteca.jar']))
    const target: Group = { ...group('modpack', 'rede'), modsSource: { kind: 'folder', folder, loader: 'forge', signature: 'jars:antiga' } }
    const { service, publishGroupInfoChanged } = setUp([target])
    const mods: ModPack = { loader: 'forge', loaderVersion: '47.4.20', files }
    let current = { ...target, minecraftVersion: '1.20.1', mods }
    vi.mocked(requireGroupSettings).mockImplementation(async () => current)
    vi.spyOn(service as unknown as { changeGroupSettings(change: object): Promise<void> }, 'changeGroupSettings').mockImplementation(async (change) => {
      current = { ...current, ...change }
    })

    vi.spyOn(service.mods as unknown as { findAddedModsUpdate(): Promise<undefined> }, 'findAddedModsUpdate').mockResolvedValue(undefined)
    expect(await service.mods.checkModsUpdate()).toBeUndefined()
    vi.mocked(isHostActive).mockResolvedValueOnce(true)
    await service.mods.separateSwallowedMods()
    expect(current.mods.files.some(({ isAdded }) => isAdded)).toBe(false)
    await service.mods.separateSwallowedMods()
    expect(current.mods.files.map(({ name, isAdded, isDependency, isGameOnly }) => ({ name, isAdded, isDependency, isGameOnly }))).toEqual([
      { name: 'do-pacote.jar' },
      { name: 'do-servidor.jar', isAdded: true, isGameOnly: true },
      { name: 'biblioteca.jar', isAdded: true, isDependency: true }
    ])
    // The screen is told, since nobody there asked for this change.
    expect(publishGroupInfoChanged).toHaveBeenCalledWith({ owner: 'dono', name: 'modpack' })
    expect(await service.mods.checkModsUpdate()).toBeUndefined()

    vi.mocked(requireGroupSettings).mockReset()
    await rm(folder, { recursive: true })
  })
})
