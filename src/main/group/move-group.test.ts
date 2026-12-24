/** A group changing places, between a Google and a GitHub in memory, with friends who were there and who were not. */
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { CreateGroupRequest, Group, LocalProfile, StorageKind, StoredRepo } from '../../shared/contract'
import { DEFAULT_SERVER_OPTIONS, EMPTY_PROFILE } from '../../shared/initial-states'
import { accountOfKind, storageKindOf } from '../../shared/storage-account'
import { FakeGitHub } from '../github/fake-github.test-support'
import { FakeGoogle } from '../google-drive/fake-google.test-support'
import { DriveAccess } from '../google-drive/drive-access'
import { openGroupStorage, type StorageCredentials } from '../group-storage/open-group-storage'
import { createGroupLease, HostLease } from '../session/host-lease'
import { runSyncPass } from '../session/sync-pass'
import { WorldSync } from '../sync/world-sync'
import { backUpWorldBranch } from './backup-branches'
import { createGroup } from './create-group'
import { GroupService, type GroupServiceDeps } from './group-service'
import { requireGroupSettings, updateGroupSettings } from './group-settings'
import { readCommandAccess, writeCommandAccess } from './stored-command-access'
import { publishPlayerProfile } from './player-profiles'

const signal = new AbortController().signal
const MOD = Buffer.from('mod feito em casa')
const LOCK_FIELDS = { playerName: 'Jogador', radminIp: '', hasUnsentWorld: false }

vi.mock('node:timers/promises', async (original) => {
  const real = await original<typeof import('node:timers/promises')>()
  return { ...real, setTimeout: (ms: number, value?: unknown, options?: object) => real.setTimeout(Math.min(ms, 1), value, options) }
})

let root: string
let google: FakeGoogle
let github: FakeGitHub

beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  root = await mkdtemp(join(tmpdir(), 'mudanca-'))
  google = new FakeGoogle()
  github = new FakeGitHub()
  vi.stubGlobal('fetch', (address: string | Request, init?: RequestInit) =>
    new URL(address instanceof Request ? address.url : address).hostname.endsWith('github.com') ? github.fetch(address, init) : google.fetch(address, init)
  )
})

afterEach(async () => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  await rm(root, { recursive: true, force: true })
})

interface PersonOptions {
  accounts?: StorageKind[]
}

/** One person's app: both accounts, or only some of them. */
function openApp(person: string, { accounts = ['github', 'google-drive'] }: PersonOptions = {}) {
  let profile: LocalProfile = { ...EMPTY_PROFILE, playerName: person }
  const signIn = (kind: StorageKind) => {
    if (kind === 'github') profile = { ...profile, account: { login: person, avatarUrl: '' } }
    else profile = { ...profile, driveAccount: { login: `${person}@x.com`, avatarUrl: '' } }
  }
  accounts.forEach(signIn)
  const drive = google.credentialsOf(`${person}@x.com`)
  const loadCredentials = async (kind: StorageKind): Promise<StorageCredentials | undefined> =>
    accountOfKind(profile, kind) && (kind === 'github' ? github.credentialsOf(person) : drive)
  const moved: string[] = []
  const progress: (number | undefined)[] = []
  const service = new GroupService({
    profiles: { load: async () => profile, update: async (change: (current: LocalProfile) => LocalProfile) => (profile = change(profile)) },
    beacon: { announce: vi.fn(), sendJoinRequest: vi.fn(), stopJoinRequest: vi.fn(), isOwnerOnline: () => true, isListening: true },
    radmin: { join: async () => true },
    loadCredentials,
    publishJoinState: vi.fn(),
    publishMoveProgress: (value?: { doneBytes: number; totalBytes: number }) => progress.push(value && value.totalBytes && value.doneBytes / value.totalBytes),
    isSessionActive: () => false,
    isGroupInUse: () => false,
    hasUnsentWorld: async () => false,
    pauseSession: async () => undefined,
    resumeSession: async () => undefined,
    moveLocalGroup: async (from: StoredRepo, to: StoredRepo) => void moved.push(`${from.owner}/${from.name} > ${to.owner}/${to.name}`)
  } as unknown as GroupServiceDeps)
  const group = (): Group => profile.groups[0]
  const storage = async (repo: StoredRepo = group()) => openGroupStorage(repo, (await loadCredentials(storageKindOf(repo)))!)
  const worldDir = join(root, person, 'mundo')
  const syncOf = async () =>
    new WorldSync({
      storage: await storage(),
      serverDir: join(root, person, 'servidor'),
      playerName: person,
      listener: { onProgress: () => undefined, onRateLimitWait: () => undefined },
      resolveWorldDir: async () => worldDir,
      readBackupLimit: async () => 1
    })
  return {
    service,
    signIn,
    moved,
    progress,
    group,
    storage,
    loadCredentials,
    addGroup: (added: Group) => (profile = { ...profile, groups: [added], activeGroup: { owner: added.owner, name: added.name } }),
    resume: async () => service.applyProfile(profile, await loadCredentials(storageKindOf(group()))),
    write: async (file: string, text: string) => {
      await mkdir(join(worldDir, file, '..'), { recursive: true })
      await writeFile(join(worldDir, file), text)
    },
    read: (file: string) => readFile(join(worldDir, file), 'utf8'),
    sync: syncOf,
    open: async () => {
      const sync = await syncOf()
      return sync.reconcile((await sync.inspect(signal)).facts, signal)
    },
    close: async () => (await syncOf()).pushFinal(signal)
  }
}

type App = ReturnType<typeof openApp>

/** Ana's group with a world, a backup, a mod no site has and Bia as an operator, who has only the first account. */
async function startGroup(kind: StorageKind) {
  const ana = openApp('ana')
  const request: CreateGroupRequest = { storage: kind, name: 'mundo', minecraftVersion: '1.20.1', isOnlineMode: true, serverOptions: DEFAULT_SERVER_OPTIONS, invitedLogins: [], mods: [], isVersionOfPack: false, radminNetwork: 'rede', radminPassword: 'senha' }
  const credentials = (await ana.loadCredentials(kind))!
  const group = await createGroup(request, kind === 'github' ? 'ana' : 'ana@x.com', credentials)
  ana.addGroup(group)
  if (kind === 'github') github.addWriter('ana/mundo', 'bia')
  else await new DriveAccess(group, group.driveFolderId!, google.credentialsOf('ana@x.com')).addMember('bia@x.com')
  await ana.open()
  await ana.write('level.dat', 'mundo 1')
  await ana.write('region/r.0.0.mca', 'casa')
  await ana.close()
  const storage = await ana.storage()
  await backUpWorldBranch(storage, 5, signal)
  await ana.write('level.dat', 'mundo 2')
  await ana.close()
  const sha1 = createHash('sha1').update(MOD).digest('hex')
  const url = await (await storage.openAssetStore(signal)).put(`${sha1}.jar`, async () => MOD)
  const file = { name: 'caseiro.jar', sha1, size: MOD.length, url, isClientOnly: false }
  const listed = { ...file, name: 'site.jar', url: 'https://cdn.modrinth.com/site.jar' }
  await updateGroupSettings(group, { mods: { loader: 'forge', loaderVersion: '47.4.20', files: [file, listed] }, operators: ['bia'] }, credentials)
  await writeCommandAccess(storage, 'bia', 'always')
  await ana.open()
  const bia = openApp('bia', { accounts: [kind] })
  bia.addGroup(group)
  await bia.open()
  return { ana, bia, group }
}

async function worldIn(app: App, repo: StoredRepo, branch = 'main') {
  const storage = await app.storage(repo)
  const { blobs } = await storage.readSnapshot((await storage.readHead(branch, signal))!, signal)
  const world = [...blobs].filter(([path]) => path.startsWith('world/'))
  return Object.fromEntries(await Promise.all(world.map(async ([path, blob]) => [path, String(await storage.downloadBlob(blob, signal))])))
}

const WORLD = { 'world/level.dat': 'mundo 2', 'world/region/r.0.0.mca': 'casa' }

for (const [from, to] of [['github', 'google-drive'], ['google-drive', 'github']] as const) {
  it(`takes the world, backups, mods and settings from ${from} to ${to}, and leaves the old ones there`, async () => {
    const { ana, group } = await startGroup(from)
    await ana.service.moveGroup(group, to)
    const moved = ana.group()
    expect(storageKindOf(moved)).toBe(to)
    expect(moved).toMatchObject({ name: 'mundo', radminNetwork: 'rede', radminPassword: 'senha', awaitsAccess: undefined })
    expect(await worldIn(ana, moved)).toEqual(WORLD)
    expect(await worldIn(ana, group)).toEqual(WORLD)
    const [backup] = await (await ana.storage()).listBranches('backup-', signal)
    expect(await worldIn(ana, moved, backup)).toEqual({ ...WORLD, 'world/level.dat': 'mundo 1' })
    const settings = await requireGroupSettings(await ana.storage())
    expect(settings).toMatchObject({ minecraftVersion: '1.20.1' })
    expect(settings.operators).toBeUndefined()
    expect(await readCommandAccess(await ana.storage())).toBeUndefined()
    const [homemade, listed] = settings.mods!.files
    expect(homemade.url).toContain(to === 'github' ? 'api.github.com/repos/ana/mundo' : 'googleapis.com')
    expect(listed.url).toBe('https://cdn.modrinth.com/site.jar')
    expect(ana.progress.filter((value) => value !== undefined).at(-1)).toBeGreaterThanOrEqual(1)
    expect(ana.progress.at(-1)).toBeUndefined()

    // The world on this PC is the same one, so playing goes on without a copy or a new download.
    expect(await ana.open()).toBe(false)
    await ana.write('level.dat', 'mundo 3')
    await ana.close()
    expect((await worldIn(ana, moved))['world/level.dat']).toBe('mundo 3')
    expect((await worldIn(ana, group))['world/level.dat']).toBe('mundo 2')
  })

  it(`leaves nothing heavy in ${from} when asked to, and a friend who was away still finds the way`, async () => {
    const { ana, bia, group } = await startGroup(from)
    await publishPlayerProfile(await bia.storage(), from === 'github' ? 'bia' : 'bia@x.com', { nick: 'Biazinha' })
    expect(await ana.service.moveGroup(group, to, true)).toBeUndefined()
    expect(await worldIn(ana, ana.group())).toEqual(WORLD)
    const [backup] = await (await ana.storage()).listBranches('backup-', signal)
    expect(await worldIn(ana, ana.group(), backup)).toEqual({ ...WORLD, 'world/level.dat': 'mundo 1' })
    const old = await ana.storage(group)
    expect(await worldIn(ana, group)).toEqual({})
    expect(await old.listBranches('backup-', signal)).toEqual([])
    // Not told yet, a friend's app must not take the emptied place for the world.
    const lease = createGroupLease(await bia.storage(), from === 'github' ? 'bia' : 'bia@x.com')
    const pass = { worldSync: await bia.sync(), lease, playerName: 'bia', isWorldOpen: async () => false, onAction: () => undefined }
    expect(await runSyncPass(pass, signal)).toEqual({ kind: 'waiting-host' })
    expect(await bia.read('level.dat')).toBe('mundo 2')
    if (from === 'github') expect(github.assetNames('ana/mundo')).toEqual([])
    else expect([...google.files.values()].filter(({ name, trashed }) => name?.startsWith('mod-') && !trashed)).toEqual([])
    await bia.service.refreshGroupSettings()
    expect(storageKindOf(bia.group())).toBe(to)
    expect(bia.group().previousNicks).toEqual(['Biazinha'])
  })

  it(`is followed by a friend who was away while it went from ${from} to ${to}`, async () => {
    const { ana, bia, group } = await startGroup(from)
    const [oldLogin, newLogin] = to === 'github' ? ['bia@x.com', 'bia'] : ['bia', 'bia@x.com']
    await publishPlayerProfile(await bia.storage(), oldLogin, { nick: 'Biazinha' })
    // Played alone while offline.
    await bia.write('level.dat', 'da bia')
    await ana.service.moveGroup(group, to)

    // An older version sees a host that never leaves, now or in a year.
    const oldPlace = await bia.storage(group)
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 365 * 24 * 60 * 60_000 })
    expect(await createGroupLease(oldPlace, oldLogin).claim(LOCK_FIELDS)).toMatchObject({ kind: 'taken', lock: { playerName: 'Atualize o app' } })
    expect(await createGroupLease(await ana.storage(group), to === 'github' ? 'ana@x.com' : 'ana').claim(LOCK_FIELDS)).toMatchObject({ kind: 'taken' })
    vi.useRealTimers()

    await bia.service.refreshGroupSettings()
    expect(storageKindOf(bia.group())).toBe(to)
    expect(bia.group()).toMatchObject({ awaitsAccess: true, previousNicks: ['Biazinha'] })
    expect(bia.moved).toHaveLength(1)
    bia.signIn(to)
    if (to === 'github') github.addWriter('ana/mundo', newLogin)
    else await new DriveAccess(ana.group(), ana.group().driveFolderId!, google.credentialsOf('ana@x.com')).addMember(newLogin)
    await bia.resume()
    await vi.waitFor(() => expect(bia.group().awaitsAccess).toBeUndefined())
    await bia.open()
    await bia.close()
    expect((await worldIn(ana, ana.group()))['world/level.dat']).toBe('da bia')
  })
}

it('goes straight to the last place when the group came back while a friend was away', async () => {
  const { ana, bia, group } = await startGroup('github')
  await ana.service.moveGroup(group, 'google-drive')
  await ana.service.moveGroup(ana.group(), 'github')
  expect(ana.group()).toMatchObject({ owner: 'ana', name: 'mundo-2' })
  await bia.service.refreshGroupSettings()
  // Never asked for a Google account.
  expect(bia.group()).toMatchObject({ owner: 'ana', name: 'mundo-2', driveFolderId: undefined })
})

it('takes along a friend who had stopped halfway, without the account of that place', async () => {
  const { ana, bia, group } = await startGroup('github')
  await ana.service.moveGroup(group, 'google-drive')
  await bia.service.refreshGroupSettings()
  expect(storageKindOf(bia.group())).toBe('google-drive')
  await ana.service.moveGroup(ana.group(), 'github')
  await bia.service.refreshGroupSettings()
  expect(bia.group()).toMatchObject({ owner: 'ana', name: 'mundo-2', driveFolderId: undefined })
})

it('refuses while someone hosts, owes the world, or left a lock behind', async () => {
  const { ana, bia, group } = await startGroup('github')
  const lease = createGroupLease(await bia.storage(), 'bia')
  await lease.claim({ ...LOCK_FIELDS, hasUnsentWorld: true })
  await expect(ana.service.moveGroup(group, 'google-drive')).rejects.toThrow('em uso')
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 24 * 60 * 60_000 })
  await expect(ana.service.moveGroup(group, 'google-drive')).rejects.toThrow('em uso')
  vi.useRealTimers()
  expect(storageKindOf(ana.group())).toBe('github')
  await lease.release()
  await ana.service.moveGroup(group, 'google-drive')
  expect(storageKindOf(ana.group())).toBe('google-drive')
})

it('cut at any point leaves the group whole where it was, and the next try goes on into the same place', async () => {
  const { ana, bia, group } = await startGroup('github')
  for (let allowed = 0; allowed < 80; allowed += 3) {
    let left = allowed
    google.nextFault = ({ method }) => (method !== 'GET' && left-- <= 0 ? 'offline' : undefined)
    const failure = await ana.service.moveGroup(group, 'google-drive').then(() => undefined, (error: unknown) => error)
    google.nextFault = () => undefined
    if (!failure) {
      expect(allowed).toBeGreaterThan(9)
      expect(await worldIn(ana, ana.group())).toEqual(WORLD)
      const folders = [...google.files.values()].filter(({ mimeType, properties }) => mimeType?.endsWith('folder') && properties.kind)
      return expect(folders).toHaveLength(1)
    }
    expect(ana.group()).toMatchObject({ owner: 'ana', name: 'mundo' })
    expect(await worldIn(bia, group)).toEqual(WORLD)
    // Free again, and nobody was sent anywhere.
    const lease = createGroupLease(await bia.storage(), 'bia')
    expect(await lease.claim(LOCK_FIELDS)).toEqual({ kind: 'claimed' })
    await lease.release()
  }
  throw new Error('a mudança nunca passou')
})

it('does not leave for a place that holds something different', async () => {
  const { ana, group } = await startGroup('github')
  const { fetch } = google
  vi.stubGlobal('fetch', async (address: string | Request, init?: RequestInit) => {
    const url = new URL(address instanceof Request ? address.url : address)
    if (url.hostname.endsWith('github.com')) return github.fetch(address, init)
    const response = await fetch(address, init)
    const text = await response.clone().text()
    // Small files travel together, so the region is somewhere inside one.
    const isWorldFile = url.searchParams.get('alt') === 'media' && text.includes('casa') && text !== String(MOD)
    return isWorldFile ? new Response('cama') : response
  })
  await expect(ana.service.moveGroup(group, 'google-drive')).rejects.toThrow('estragado')
  expect(storageKindOf(ana.group())).toBe('github')
  expect(github.readText('ana/mundo', 'lock', 'host.json')).toBeUndefined()
})

it('stops when the same account took the lock on another PC', async () => {
  const { ana, group } = await startGroup('github')
  const { retire } = HostLease.prototype
  vi.spyOn(HostLease.prototype, 'retire').mockImplementationOnce(async function (this: HostLease, movedTo, startedAt) {
    // The services only tell the time in seconds.
    await new Promise((resolve) => setTimeout(resolve, 1_100))
    await createGroupLease(await ana.storage(group), 'ana').claim({ ...LOCK_FIELDS, radminIp: '26.0.0.1' })
    return retire.call(this, movedTo, startedAt)
  })
  await expect(ana.service.moveGroup(group, 'google-drive')).rejects.toThrow('outro PC')
  expect(storageKindOf(ana.group())).toBe('github')
  expect(github.readText('ana/mundo', 'lock', 'host.json')).toContain('26.0.0.1')
})

it('cancelled, frees the group before answering', async () => {
  const { ana, group } = await startGroup('google-drive')
  google.latencyMs = () => 20
  const running = ana.service.moveGroup(group, 'github')
  await vi.waitFor(() => expect(google.textOf('lock')).not.toBe(''))
  await expect(ana.service.switchGroup(group)).rejects.toThrow('mudando')
  await ana.service.cancelGroupMove()
  expect(google.textOf('lock')).toBe('')
  await running
  expect(storageKindOf(ana.group())).toBe('google-drive')
})
