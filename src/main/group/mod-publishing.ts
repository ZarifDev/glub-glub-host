import type { GroupServiceDeps } from './group-service'
import { GROUP_CHANGED_MESSAGE, SavedGroups } from './saved-groups'
import type { Group, ModFile, ModPack, ModsSource, ModsUpdate, PcMod, TransferProgress, WorldRepo, PendingMod } from '../../shared/contract'
import { isModJar, isPackArchive } from '../../shared/pack-file'
import { describeError } from '../../shared/describe-error'
import { isHostActive } from '../session/host-lease'
import { dropPendingMod, markPendingFailure, pendingModOf, queueMods, readPendingMods } from '../mods/pending-mods'
import { canManage, isSameRepo } from '../../shared/world-repo'
import { addedFiles, addJarsToPack, applyAddedUpdates, composePack, emptyPack, findAddedUpdates, removeFromPack, separateFromPack, type ModGroup } from '../mods/added-mods'
import { findLatestRelease } from '../mods/curseforge-pack'
import { isComparableSignature, readModsSignature } from '../mods/mods-signature'
import { listPcMods } from '../mods/pc-mods'
import { publishCurseForgePack, publishPackArchive } from '../mods/publish-archive'
import { findNewerRelease } from '../mods/detect-modpack'
import { findGameFolder } from '../mods/game-folder'
import { readPlacedMods } from '../mods/launcher-copies'
import { detectPackLoader } from '../mods/pack-loader-version'
import { ModUpload } from '../mods/mod-upload'
import { publishMods } from '../mods/publish-mods'
import { isPackGameOnly, withPackSide } from '../mods/pack-side'
import { openGroupStorage, type StorageCredentials } from '../group-storage/open-group-storage'
import { SerialQueue } from '../storage/serial-queue'
import { requireGroupSettings, type SettingsChange } from './group-settings'

const MODS_BUSY_MESSAGE = 'Já há um envio de mods'
const PREPARING_MODS: TransferProgress = { doneBytes: 0, totalBytes: 0 }
const NO_PACK_MESSAGE = 'O servidor não tem mods'

interface PackRequest {
  signal: AbortSignal
  /** What the group has now. */
  current?: ModPack
  group: Group
  credentials: StorageCredentials
  minecraftVersion: string
  onProgress: (progress: TransferProgress) => void
}

interface ModsChange extends PackRequest {
  mods?: ModPack
  installedModsDir: string
}

interface PendingUpdate {
  update: ModsUpdate
  apply(): Promise<void>
}

const asAdded = (file: ModFile): ModFile => ({ ...file, isAdded: true })

interface GroupSettingsWriter {
  assertNoActiveSession(): void
  change(change: SettingsChange, repo?: WorldRepo): Promise<void>
}

/** The mod list of the group in use: publishing the pack, adding and removing mods and following updates. */
export class ModPublishing {
  private isChangingMods = false
  private manualUpload?: ModUpload
  // Every write of the mod list reads it first, so two at once would undo one another.
  private readonly modsQueue = new SerialQueue()

  private readonly pendingQueue = new SerialQueue()
  /** The one of the list on its way up. */
  private waitingSend?: { path: string; abort: AbortController }

  get isPublishing(): boolean {
    return this.isChangingMods || !!this.manualUpload
  }

  constructor(
    private readonly deps: GroupServiceDeps,
    private readonly saved: SavedGroups,
    private readonly settings: GroupSettingsWriter
  ) {}

  cancelModUpload(id: string): void {
    this.manualUpload?.cancel(id)
  }

  async runModUpload(send: (upload: ModUpload) => Promise<void>): Promise<void> {
    if (this.isPublishing) throw new Error(MODS_BUSY_MESSAGE)
    const upload = new ModUpload(this.deps.publishModUpload)
    this.manualUpload = upload
    try {
      upload.prepare()
      await send(upload)
    } catch (error) {
      if (!upload.signal.aborted) throw error
    } finally {
      this.manualUpload = undefined
      upload.close()
    }
  }

  publishMods(folder: string, expected?: WorldRepo, upload?: ModUpload): Promise<void> {
    return this.publishPack(async ({ group, credentials, minecraftVersion, current, onProgress, signal }) => {
      if (expected && !isSameRepo(group, expected)) throw new Error(GROUP_CHANGED_MESSAGE)
      const gameDir = await findGameFolder(folder)
      const loader = await detectPackLoader(gameDir)
      const signature = await readModsSignature(folder)
      const placed = await readPlacedMods(gameDir)
      const ofGroup = current?.files.filter((file) => placed.has(file.name)) ?? []
      const skippedMods = new Set(ofGroup.map((file) => file.name))
      const mods = await publishMods({ repo: group, credentials, folder, skippedMods, current, loader, minecraftVersion, jarHashesPath: this.deps.jarHashesPath, extrasCache: this.deps.extrasCache, onProgress, signal })
      return { mods, source: { kind: 'folder', folder, loader, signature }, added: ofGroup.filter((file) => !file.isAdded).map(asAdded) }
    }, upload)
  }

  private followPack(expected: WorldRepo, slug: string): Promise<void> {
    return this.publishPack(async ({ group, credentials, minecraftVersion, current, onProgress, signal }) => {
      if (!isSameRepo(group, expected)) throw new Error(GROUP_CHANGED_MESSAGE)
      const { pack, release } = await publishCurseForgePack({
        repo: group,
        credentials,
        slug,
        minecraftVersion,
        current,
        digestCachePath: this.deps.modDigestCachePath,
        extrasCache: this.deps.extrasCache,
        onProgress,
        signal
      })
      return { mods: pack, source: { kind: 'curseforge', slug, fileId: release.fileId } }
    })
  }

  private publishPack(build: (request: PackRequest) => Promise<{ mods: ModPack; source?: ModsSource; added?: ModFile[] }>, upload?: ModUpload): Promise<void> {
    return this.changeMods(async ({ group, credentials, minecraftVersion, installedModsDir, mods: current, onProgress, signal }) => {
      // Reading the files comes first and takes long by itself.
      onProgress(PREPARING_MODS)
      const { mods, source, added: separated = [] } = await build({ group, credentials, minecraftVersion, current, onProgress, signal })
      signal.throwIfAborted()
      const added = [...(current ? addedFiles(current) : []), ...separated]
      const published = await composePack({ repo: group, credentials, minecraftVersion, installedModsDir, signal }, mods, added)
      // A newer release of a client-side pack is still client-side.
      const composed = current && isPackGameOnly(current) ? withPackSide(published, true) : published
      upload?.commit()
      await this.settings.change({ mods: composed }, group)
      await this.saved.update(group, { modsSource: source })
    }, upload)
  }

  /** One change to the mod list at a time: each one starts from what the last left. */
  private async changeMods(change: (request: ModsChange) => Promise<void>, upload?: ModUpload): Promise<void> {
    this.settings.assertNoActiveSession()
    if (this.isChangingMods || this.manualUpload !== upload) throw new Error(MODS_BUSY_MESSAGE)
    upload?.prepare()
    const signal = upload?.signal ?? this.waitingSend?.abort.signal ?? new AbortController().signal
    this.isChangingMods = true
    const onProgress = (progress: TransferProgress) => this.deps.publishModsProgress(progress)
    try {
      await this.modsQueue.run(async () => {
        const { credentials, group } = await this.saved.requireManagedGroup()
        const { minecraftVersion, mods } = await requireGroupSettings(openGroupStorage(group, credentials), signal)
        const installedModsDir = this.deps.installedModsDirOf(group)
        signal.throwIfAborted()
        await change({ group, credentials, minecraftVersion, mods, installedModsDir, onProgress, signal })
        this.deps.publishGroupInfoChanged({ owner: group.owner, name: group.name })
      })
    } catch (error) {
      if (!signal.aborted) console.warn('Mods não enviados', error)
      throw error
    } finally {
      this.isChangingMods = false
      this.deps.publishModsProgress(undefined)
    }
  }

  async addMods(paths: string[], upload: ModUpload): Promise<void> {
    const { group, credentials } = await this.saved.requireManagedGroup()
    if (await this.isServerOpen(group, credentials, upload.signal)) {
      upload.commit()
      return queueMods(this.deps.pendingModsPathOf(group), paths.map(pendingModOf))
    }
    await this.sendMods(group, paths, upload)
  }

  async listPendingMods(): Promise<PendingMod[]> {
    const { group } = await this.saved.requireActiveGroup()
    return readPendingMods(this.deps.pendingModsPathOf(group))
  }

  async removePendingMod(path: string): Promise<void> {
    const { group } = await this.saved.requireActiveGroup()
    await dropPendingMod(this.deps.pendingModsPathOf(group), path)
    // A whole modpack may be minutes from the end.
    if (this.waitingSend?.path === path) this.waitingSend.abort.abort()
  }

  /** Sends what waited for the server to close, one file at a time. True when something went up. */
  async sendPendingMods(): Promise<boolean> {
    // Looked at every few seconds, while a pass may take minutes: a second one would send the same files again.
    return this.pendingQueue.isBusy ? false : this.pendingQueue.run(() => this.sendWaiting())
  }

  private async sendWaiting(): Promise<boolean> {
    const { group, credentials, profile } = await this.saved.requireSignedIn()
    if (!group || !canManage(group, profile.account.login) || this.isPublishing) return false
    const list = this.deps.pendingModsPathOf(group)
    let hasSent = false
    for (const { path } of await readPendingMods(list)) {
      if (await this.isServerOpen(group, credentials)) break
      const abort = new AbortController()
      this.waitingSend = { path, abort }
      try {
        await this.sendMods(group, [path])
        await dropPendingMod(list, path)
        hasSent = true
      } catch (error) {
        if (abort.signal.aborted) continue
        // A server that opened meanwhile is not the file's fault.
        if (await this.isServerOpen(group, credentials)) break
        await markPendingFailure(list, path, describeError(error))
      } finally {
        this.waitingSend = undefined
      }
    }
    return hasSent
  }

  private async isServerOpen(group: Group, credentials: StorageCredentials, signal?: AbortSignal): Promise<boolean> {
    return this.deps.isSessionActive() || isHostActive(openGroupStorage(group, credentials), signal)
  }

  /** What a new group starts with goes up from the list, where whatever fails is shown and tried again. */
  async queueFirstMods(repo: WorldRepo, mods: PendingMod[]): Promise<void> {
    if (mods.length > 0) await queueMods(this.deps.pendingModsPathOf(repo), mods)
  }

  /** A pack goes first, be it a folder or a zip, so the jars picked with it land on top. */
  private async sendMods(expected: WorldRepo, paths: string[], upload?: ModUpload): Promise<void> {
    const jars = paths.filter(isModJar)
    const archives = paths.filter(isPackArchive)
    const folders = paths.filter((path) => !jars.includes(path) && !archives.includes(path))
    for (const folder of folders) await this.publishMods(folder, expected, upload)
    for (const archive of archives) await this.addPackArchive(expected, archive, upload)
    if (jars.length === 0) return
    await this.changeMods(async ({ group, credentials, minecraftVersion, installedModsDir, mods, signal }) => {
      if (!isSameRepo(group, expected)) throw new Error(GROUP_CHANGED_MESSAGE)
      const pack = mods ?? (await emptyPack(jars[0], minecraftVersion))
      const next = await addJarsToPack({ repo: group, credentials, minecraftVersion, installedModsDir, signal }, pack, jars)
      upload?.commit()
      await this.settings.change({ mods: next }, group)
    }, upload)
  }

  private addPackArchive(expected: WorldRepo, path: string, upload?: ModUpload): Promise<void> {
    return this.publishPack(async ({ group, credentials, minecraftVersion, current, onProgress, signal }) => {
      if (!isSameRepo(group, expected)) throw new Error(GROUP_CHANGED_MESSAGE)
      const request = { repo: group, credentials, minecraftVersion, current, digestCachePath: this.deps.modDigestCachePath, extrasCache: this.deps.extrasCache, onProgress, signal }
      return { mods: await publishPackArchive(path, request) }
    }, upload)
  }

  removeAddedMod(sha1: string): Promise<void> {
    return this.changeAddedMods(async (target, pack) => {
      const next = await removeFromPack(target, pack, sha1)
      // With nothing left the group is vanilla again, and its version can change.
      return next.files.length === 0 ? undefined : next
    })
  }

  setModGameOnly(repo: WorldRepo, sha1: string, isGameOnly: boolean): Promise<void> {
    return this.changeSides(repo, (mods) => ({ ...mods, files: mods.files.map((file) => (file.sha1 === sha1 ? { ...file, isGameOnly } : file)) }))
  }

  setPackGameOnly(repo: WorldRepo, isGameOnly: boolean): Promise<void> {
    return this.changeSides(repo, (mods) => withPackSide(mods, isGameOnly))
  }

  private changeSides(repo: WorldRepo, change: (mods: ModPack) => ModPack): Promise<void> {
    return this.modsQueue.run(() =>
      this.settings.change(({ mods }) => {
        if (!mods) throw new Error(NO_PACK_MESSAGE)
        return { mods: change(mods) }
      }, repo)
    )
  }

  private changeAddedMods(compose: (target: ModGroup, pack: ModPack) => Promise<ModPack | undefined>): Promise<void> {
    return this.changeMods(async ({ group, credentials, minecraftVersion, installedModsDir, mods }) => {
      if (!mods) throw new Error(NO_PACK_MESSAGE)
      await this.settings.change({ mods: await compose({ repo: group, credentials, minecraftVersion, installedModsDir }, mods) }, group)
    })
  }

  async listPcMods(): Promise<PcMod[]> {
    const { credentials, group } = await this.saved.requireManagedGroup()
    const { minecraftVersion, mods } = await requireGroupSettings(openGroupStorage(group, credentials))
    return listPcMods(mods, minecraftVersion)
  }

  /** The mods added one by one stay; without any, the group goes back to vanilla. */
  async removePack(): Promise<void> {
    await this.changeMods(async ({ mods, group }) => {
      if (!mods) return
      const added = addedFiles(mods)
      const kept = { loader: mods.loader, loaderVersion: mods.loaderVersion, files: added }
      await this.settings.change({ mods: added.length === 0 ? undefined : kept }, group)
      await this.saved.update(group, { modsSource: undefined })
    })
  }

  /** Only tells: the owner decides when the group changes. */
  async checkModsUpdate(): Promise<ModsUpdate | undefined> {
    return (await this.findModsUpdate())?.update
  }

  async updateMods(): Promise<void> {
    await (await this.findModsUpdate())?.apply()
  }

  private async findModsUpdate(): Promise<PendingUpdate | undefined> {
    const { group, profile } = await this.saved.requireSignedIn()
    if (!group || !canManage(group, profile.account.login)) return undefined
    // The pack first: it may bring what was added by hand.
    return (await this.findPackUpdate(group)) ?? this.findAddedModsUpdate(group)
  }

  private async findPackUpdate(group: Group): Promise<PendingUpdate | undefined> {
    const source = group.modsSource
    if (!source) return undefined
    const newer =
      source.kind === 'folder'
        ? await findNewerRelease(source.folder)
        : { slug: source.slug, release: await findLatestRelease(source.slug) }
    if (newer && !(source.kind === 'curseforge' && source.fileId === newer.release.fileId)) {
      const version = newer.release.fileName.replace(/\.zip$/i, '')
      return { update: { version }, apply: () => this.followPack(group, newer.slug) }
    }
    if (source.kind === 'folder' && !isComparableSignature(source.signature)) {
      await this.saved.rememberPackFolder(group, source.folder, source.loader)
    }
    if (source.kind === 'folder' && isComparableSignature(source.signature) && (await readModsSignature(source.folder)) !== source.signature) {
      return { update: { version: 'Pasta alterada' }, apply: () => this.publishMods(source.folder, group) }
    }
    return undefined
  }

  /** Mods added to the group that an earlier version took for the pack's, for having put them in its folder. */
  private async findSwallowedMods(group: Group, folder: string): Promise<ModFile[]> {
    const placed = await readPlacedMods(await findGameFolder(folder))
    if (placed.size === 0) return []
    const { credentials } = await this.saved.requireSignedIn()
    const { mods } = await requireGroupSettings(openGroupStorage(group, credentials))
    return mods?.files.filter((file) => !file.isAdded && placed.has(file.name)) ?? []
  }

  /** Undone without asking: the player never chose it. While a server is open it waits for the next look. */
  async separateSwallowedMods(): Promise<void> {
    const { group, profile, credentials } = await this.saved.requireSignedIn()
    if (group?.modsSource?.kind !== 'folder' || !canManage(group, profile.account.login) || this.isPublishing) return
    const { folder } = group.modsSource
    if ((await this.findSwallowedMods(group, folder)).length === 0 || (await this.isServerOpen(group, credentials))) return
    const serverMods = await this.deps.readLastServerMods(group)
    await this.changeAddedMods(async (target, pack) => {
      if (!isSameRepo(target.repo, group)) throw new Error(GROUP_CHANGED_MESSAGE)
      return separateFromPack(target, pack, await this.findSwallowedMods(group, folder), serverMods)
    })
    console.log('Mods adicionados separados do pack')
  }

  private async findAddedModsUpdate(group: Group): Promise<PendingUpdate | undefined> {
    const { credentials } = await this.saved.requireSignedIn()
    const { mods, minecraftVersion } = await requireGroupSettings(openGroupStorage(group, credentials))
    const updates = mods ? await findAddedUpdates(mods, minecraftVersion) : []
    if (updates.length === 0) return undefined
    const version = updates.length === 1 ? updates[0].file.name.replace(/\.jar$/i, '') : `${updates.length} mods`
    return { update: { version }, apply: () => this.changeAddedMods((target, pack) => {
      if (!isSameRepo(target.repo, group)) throw new Error(GROUP_CHANGED_MESSAGE)
      return applyAddedUpdates(target, pack, updates)
    }) }
  }
}
