/** The real sync over a Google in memory: worlds passed around, cut uploads and hosts that meet. */
import { randomBytes } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backUpWorldBranch } from '../group/backup-branches'
import { updateGroupSettings, writeGroupSettings, readGroupSettings } from '../group/group-settings'
import { readCommandAccess, writeCommandAccess } from '../group/stored-command-access'
import { publishPlayerProfile, readPlayerProfile } from '../group/player-profiles'
import { listCloudBackups } from '../group/world-backups'
import { BranchMovedError } from '../group-storage/group-storage'
import { WorldSync } from '../sync/world-sync'
import { DriveAccess } from './drive-access'
import { createDriveGroup, listSharedDriveGroups } from './drive-groups'
import { DriveStorage } from './drive-storage'
import { FakeGoogle } from './fake-google.test-support'

const ANA = 'ana@x.com'
const BIA = 'bia@x.com'
const signal = new AbortController().signal
const DAY_MS = 24 * 60 * 60_000

vi.mock('node:timers/promises', async (original) => {
  const real = await original<typeof import('node:timers/promises')>()
  return { ...real, setTimeout: (ms: number, value?: unknown, options?: object) => real.setTimeout(Math.min(ms, 2), value, options) }
})

let root: string
let google: FakeGoogle
let folderId: string

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  root = await mkdtemp(join(tmpdir(), 'drive-'))
  google = new FakeGoogle()
  vi.stubGlobal('fetch', google.fetch)
  const owner = google.credentialsOf(ANA)
  const repo = await createDriveGroup('mundo', owner)
  folderId = repo.driveFolderId!
  await new DriveAccess(repo, folderId, owner).addMember(BIA)
})

afterEach(async () => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  await rm(root, { recursive: true, force: true })
})

const storageOf = (login: string) => new DriveStorage(folderId, google.credentialsOf(login))

function setUpPc(login: string) {
  const worldDir = join(root, login, 'saves', 'mundo')
  const sync = new WorldSync({
    storage: storageOf(login),
    serverDir: join(root, login, 'servidor'),
    playerName: login,
    listener: { onProgress: () => undefined, onRateLimitWait: () => undefined },
    resolveWorldDir: async () => worldDir,
    readBackupLimit: async () => 1
  })
  return {
    sync,
    write: async (file: string, text: string | Buffer) => {
      await mkdir(join(worldDir, file, '..'), { recursive: true })
      await writeFile(join(worldDir, file), text)
    },
    read: (file: string) => readFile(join(worldDir, file), 'utf8'),
    open: async () => sync.reconcile((await sync.inspect(signal)).facts, signal),
    close: () => sync.pushFinal(signal)
  }
}

async function shareFirstWorld() {
  const ana = setUpPc(ANA)
  const bia = setUpPc(BIA)
  await ana.open()
  await ana.write('level.dat', 'mundo 1')
  await ana.write('region/r.0.0.mca', 'casa')
  await ana.close()
  await bia.open()
  return { ana, bia }
}

describe('a world in Google Drive', () => {
  it('goes back and forth, sending only what changed', async () => {
    const { ana, bia } = await shareFirstWorld()
    expect(await bia.read('region/r.0.0.mca')).toBe('casa')
    await bia.write('region/r.1.0.mca', 'mina')
    const uploads = google.countUploads()
    await bia.close()
    // The new file and the list of files.
    expect(google.countUploads() - uploads).toBe(2)
    await ana.open()
    expect(await ana.read('region/r.1.0.mca')).toBe('mina')
    expect(await ana.read('level.dat')).toBe('mundo 1')
  })

  it('takes a file too big for a single request', async () => {
    const { ana, bia } = await shareFirstWorld()
    const big = Buffer.alloc(6 * 1024 * 1024, 7)
    await ana.write('region/r.9.9.mca', big)
    await ana.close()
    await bia.open()
    expect((await bia.read('region/r.9.9.mca')).length).toBe(big.length)
  })

  it('stays whole for everyone when an upload is cut at any point, and goes through on the next try', async () => {
    const { ana } = await shareFirstWorld()
    await ana.write('level.dat', 'mundo 2')
    await ana.write('region/r.0.0.mca', 'castelo')
    for (let allowed = 0; allowed < 20; allowed++) {
      let left = allowed
      let isCut = false
      google.nextFault = ({ user, method }) => {
        if (user !== ANA || (method === 'GET' && !isCut)) return undefined
        isCut ||= left-- <= 0
        return isCut ? 'offline' : undefined
      }
      const failure = await ana.close().then(() => undefined, (error: unknown) => error)
      google.nextFault = () => undefined
      const seen = setUpPc(BIA)
      await seen.open()
      const world = [await seen.read('level.dat'), await seen.read('region/r.0.0.mca')]
      if (!failure) {
        expect(world).toEqual(['mundo 2', 'castelo'])
        return expect(allowed).toBeGreaterThan(2)
      }
      expect(world).toEqual(['mundo 1', 'casa'])
    }
    throw new Error('o envio nunca passou')
  })

  it('counts an upload whose last answer was lost as sent', async () => {
    const { ana, bia } = await shareFirstWorld()
    await ana.write('level.dat', 'mundo 2')
    google.nextFault = ({ url }) => {
      if (!url.pathname.endsWith(':batchUpdate')) return undefined
      google.nextFault = () => undefined
      return 'lost-answer'
    }
    await ana.close()
    await bia.open()
    expect(await bia.read('level.dat')).toBe('mundo 2')
  })

  it('never lets one of two uploads at the same moment cover the other', async () => {
    const { ana, bia } = await shareFirstWorld()
    await ana.write('level.dat', 'da ana')
    await bia.write('level.dat', 'da bia')
    google.latencyMs = () => 1
    const results = await Promise.allSettled([ana.close(), bia.close()])
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1)
    const loser = results.find((result) => result.status === 'rejected')
    expect((loser as PromiseRejectedResult).reason).toBeInstanceOf(BranchMovedError)
  })

  it('refuses an upload from an old world even when the read says nothing changed', async () => {
    const { ana, bia } = await shareFirstWorld()
    await bia.write('level.dat', 'mundo 2')
    await bia.close()
    await ana.write('level.dat', 'velho')
    // Ana's reads keep showing the world from before Bia's.
    google.staleReads = () => 1
    await expect(ana.close()).rejects.toThrow()
    google.staleReads = () => 0
    const seen = setUpPc(BIA)
    await seen.open()
    expect(await seen.read('level.dat')).toBe('mundo 2')
  })

  it('does not take a damaged register for a group without a world', async () => {
    const { bia } = await shareFirstWorld()
    google.setText('main', 'texto qualquer')
    await expect(bia.open()).rejects.toThrow('ilegível')
    google.setText('main', '{}')
    await expect(bia.open()).rejects.toThrow('ilegível')
  })

  it('does not write outside the world folder, whatever the list of files says', async () => {
    const { bia } = await shareFirstWorld()
    const { commit } = JSON.parse(google.textOf('main')) as { commit: string }
    const snapshot = google.files.get(commit)!
    const listed = JSON.parse(snapshot.content.toString())
    for (const path of ['world/../../fora.txt', 'world/..\\fora.txt', 'C:/fora.txt', '/fora.txt']) {
      snapshot.content = Buffer.from(JSON.stringify({ ...listed, files: { [path]: Object.values(listed.files)[0] } }))
      await expect(storageOf(BIA).readSnapshot(commit, signal)).rejects.toThrow('inválida')
    }
    expect(await bia.read('level.dat')).toBe('mundo 1')
  })

  it('refuses a file whose bytes are not the ones listed', async () => {
    await shareFirstWorld()
    const storage = storageOf(ANA)
    const { blobs } = await storage.readSnapshot((await storage.readHead('main', signal))!, signal)
    const blob = blobs.get('world/level.dat')!
    google.files.get(blob.fileId!)!.content = Buffer.from('cortado')
    await expect(storage.downloadBlob(blob, signal)).rejects.toThrow('estragado')
  })
})

describe('settings, players and copies in Google Drive', () => {
  const settings = { minecraftVersion: '1.20.1', radminNetwork: 'rede', radminPassword: 'senha' }

  it('keeps both changes when two members write different files at once', async () => {
    google.latencyMs = () => 1
    await Promise.all([
      publishPlayerProfile(storageOf(ANA), ANA, { nick: 'Ana' }),
      publishPlayerProfile(storageOf(BIA), BIA, { nick: 'Bia' })
    ])
    expect(await readPlayerProfile(storageOf(ANA), BIA)).toMatchObject({ nick: 'Bia' })
    expect(await readPlayerProfile(storageOf(BIA), ANA)).toMatchObject({ nick: 'Ana' })
  })

  it('changes the settings without touching the world', async () => {
    await writeGroupSettings(storageOf(ANA), Buffer.from(JSON.stringify(settings)))
    await shareFirstWorld()
    await updateGroupSettings({ owner: ANA, name: 'mundo', driveFolderId: folderId }, { minecraftVersion: '1.21' }, google.credentialsOf(ANA))
    expect(await readGroupSettings(storageOf(BIA))).toMatchObject({ minecraftVersion: '1.21', radminNetwork: 'rede' })
    const storage = storageOf(BIA)
    expect((await storage.readSnapshot((await storage.readHead('main', signal))!, signal)).blobs.has('world/level.dat')).toBe(true)
  })

  it('changes who may use commands without moving the world, even while a server is open', async () => {
    await shareFirstWorld()
    const storage = storageOf(ANA)
    const head = await storage.readHead('main', signal)
    await writeCommandAccess(storage, 'ana', 'hosting')
    // Two PCs at once: the one that lost the race reads again instead of undoing the other.
    await Promise.all([writeCommandAccess(storage, 'Bia', 'always'), writeCommandAccess(storageOf(BIA), 'caio', 'never')])
    expect(await readCommandAccess(storage)).toEqual({ ana: 'hosting', bia: 'always', caio: 'never' })
    expect(await storage.readHead('main', signal)).toBe(head)
  })

  it('asks for one thing only when nothing changed', async () => {
    await writeGroupSettings(storageOf(ANA), Buffer.from(JSON.stringify(settings)))
    const bia = storageOf(BIA)
    await readGroupSettings(bia)
    const calls = google.calls.length
    await readGroupSettings(bia)
    await bia.readHead('main', signal)
    expect(google.calls.slice(calls).map(({ url }) => url.hostname)).toEqual(['docs.googleapis.com', 'docs.googleapis.com'])
  })

  it('trashes what no world uses any more, a day later, and never a copy', async () => {
    const { ana } = await shareFirstWorld()
    await backUpWorldBranch(storageOf(ANA), 5, signal)
    const named = (content: string) => [...google.files.values()].find((file) => file.content.toString().includes(content))!
    for (const text of ['mundo 2', 'mundo 3', 'mundo 4']) {
      await ana.write('level.dat', text)
      await ana.close()
    }
    await storageOf(ANA).dropUnusedFiles()
    expect(named('mundo 2').trashed).toBe(false)
    vi.setSystemTime(Date.now() + 2 * DAY_MS)
    await storageOf(ANA).dropUnusedFiles()
    // In the copy, replaced long ago, the one just before, and the current one.
    expect(['mundo 1', 'mundo 2', 'mundo 3', 'mundo 4'].map((text) => named(text).trashed)).toEqual([false, true, false, false])
    expect(await listCloudBackups(storageOf(BIA), signal)).toHaveLength(1)
  })

  it('sends and downloads only the chunks that changed, and a newcomer still gets it whole', async () => {
    const { ana, bia } = await shareFirstWorld()
    const region = randomBytes(2 * 1024 * 1024)
    await ana.write('region/r.0.0.mca', region)
    await ana.close()
    await bia.sync.pull(signal)
    const before = new Set(google.files.keys())
    for (const sector of [3, 200]) {
      randomBytes(4096).copy(region, sector * 4096)
      await ana.write('region/r.0.0.mca', region)
      await ana.close()
    }
    const sent = [...google.files].filter(([id]) => !before.has(id)).reduce((sum, [, { content }]) => sum + content.length, 0)
    expect(sent).toBeLessThan(40_000)
    await bia.sync.pull(signal)
    expect(await bia.read('region/r.0.0.mca')).toBe(region.toString('utf8'))
    const { blobs } = await storageOf(BIA).readSnapshot((await storageOf(BIA).readHead('main', signal))!, signal)
    expect((await storageOf(BIA).downloadBlob(blobs.get('world/region/r.0.0.mca')!, signal)).equals(region)).toBe(true)
  })

  it('drops the oldest copies even when another member made them', async () => {
    const { ana } = await shareFirstWorld()
    await storageOf(BIA).createBranch('backup-2026-01-01-10-00-00', (await storageOf(BIA).readHead('main', signal))!, signal)
    await ana.write('level.dat', 'mundo 2')
    await storageOf(ANA).deleteBranch('backup-2026-01-01-10-00-00', signal)
    expect(await storageOf(BIA).listBranches('backup-', signal)).toEqual([])
  })
})

describe('who can reach a group in Google Drive', () => {
  it('shows it only to members, and stops when one is removed', async () => {
    const access = (login: string) => new DriveAccess({ owner: ANA, name: 'mundo' }, folderId, google.credentialsOf(login))
    expect(await access('estranho@x.com').claim()).toBeUndefined()
    expect(await access(BIA).claim()).toMatchObject({ owner: ANA, name: 'mundo', isAdmin: false })
    expect(await access(BIA).listMembers()).toEqual([{ login: ANA, isOwner: true }, { login: BIA, isOwner: false }])
    await access(ANA).removeMember(BIA)
    expect(await access(BIA).claim()).toBeUndefined()
    await expect(access(ANA).addMember('sem-arroba')).rejects.toThrow('e-mail')
  })

  it('copies inside Drive a mod another server of the same person has, without sending it again', async () => {
    const mod = Buffer.from('mod grande')
    await (await storageOf(ANA).openAssetStore()).put('abc.jar', async () => mod)
    const other = await createDriveGroup('segundo', google.credentialsOf(ANA))
    const readAgain = vi.fn(async () => mod)
    const store = await new DriveStorage(other.driveFolderId!, google.credentialsOf(ANA)).openAssetStore()
    const url = await store.put('abc.jar', readAgain)
    expect(readAgain).not.toHaveBeenCalled()
    const response = await fetch(url, { headers: { Authorization: `Bearer ${await google.credentialsOf(ANA).readAccessToken()}` } })
    expect(await response.text()).toBe('mod grande')
  })

  it('shows a group shared with someone only to that person, not to its owner', async () => {
    expect(await listSharedDriveGroups(google.credentialsOf(BIA))).toEqual([{ owner: ANA, name: 'mundo', driveFolderId: folderId }])
    expect(await listSharedDriveGroups(google.credentialsOf(ANA))).toEqual([])
  })

  it('keeps what a removed member sent, even if they erase it afterwards', async () => {
    const { bia } = await shareFirstWorld()
    await bia.write('level.dat', 'da bia')
    await bia.close()
    await backUpWorldBranch(storageOf(BIA), 5, signal)
    await publishPlayerProfile(storageOf(BIA), BIA, { nick: 'Bia' })
    await new DriveAccess({ owner: ANA, name: 'mundo' }, folderId, google.credentialsOf(ANA)).removeMember(BIA)
    for (const [id, { owner }] of google.files) if (owner === BIA) google.files.delete(id)
    const storage = storageOf(ANA)
    const backup = await storage.readHead((await storage.listBranches('backup-', signal))[0], signal)
    for (const commit of [await storage.readHead('main', signal), backup]) {
      const { blobs } = await storage.readSnapshot(commit!, signal)
      const contents = await Promise.all([...blobs.values()].map((blob) => storage.downloadBlob(blob, signal)))
      expect(contents.map(String).sort()).toEqual(['casa', 'da bia'])
    }
    expect(await readPlayerProfile(storage, BIA)).toMatchObject({ nick: 'Bia' })
  })

  it('keeps the mods a removed member sent', async () => {
    await shareFirstWorld()
    const url = await (await storageOf(BIA).openAssetStore()).put('abc.jar', async () => Buffer.from('mod'))
    const settings = { minecraftVersion: '1.20.1', mods: { loader: 'forge' as const, loaderVersion: '47', files: [{ name: 'abc.jar', sha1: 'abc', size: 3, url }] } }
    await writeGroupSettings(storageOf(BIA), Buffer.from(JSON.stringify(settings)))
    await new DriveAccess({ owner: ANA, name: 'mundo' }, folderId, google.credentialsOf(ANA)).removeMember(BIA)
    for (const [id, { owner }] of google.files) if (owner === BIA) google.files.delete(id)
    const kept = (await readGroupSettings(storageOf(ANA)))!.mods!.files[0]
    expect(kept.url).not.toBe(url)
    const response = await fetch(kept.url, { headers: { Authorization: `Bearer ${await google.credentialsOf(ANA).readAccessToken()}` } })
    expect(await response.text()).toBe('mod')
  })

  it('refuses the name of another group of the same owner', async () => {
    const owner = google.credentialsOf(ANA)
    await createDriveGroup('outro', owner)
    const access = new DriveAccess({ owner: ANA, name: 'mundo' }, folderId, owner)
    await expect(access.rename('Outro')).rejects.toThrow('Já existe')
    expect(await access.rename('novo')).toMatchObject({ name: 'novo' })
  })
})
