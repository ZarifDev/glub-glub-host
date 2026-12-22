import { totalmem } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import type { WorldRepo, ModPack } from '../../shared/contract'
import { openGroupStorage, type StorageCredentials } from '../group-storage/open-group-storage'
import { readGroupSettings } from '../group/group-settings'
import { timed } from '../session/step-timing'
import { serverMemoryMb } from '../session/minecraft/memory-budget'
import { protectEntityTicks } from '../session/minecraft/entity-ticks'
import type { ProgressListener } from '../setup/download-file'
import { ensureJava } from '../setup/java-runtime'
import { assertSafeVersion, fetchServerRelease } from '../setup/version-manifest'
import { pathExists } from '../storage/stored-file'
import { syncPathsFor } from '../sync/sync-paths'
import { LAUNCHER_PROFILE_FILES } from '../launcher/official-profiles'
import type { WorldLocation } from '../world/world-location'
import type { PlayerProfile } from '../group/player-profiles'
import { writeMemberSkins } from './member-skins'
import { GAME_FOLDERS_RECORD, isAnyGameRunning, isLoadedOutdated, listOpenGames, listRunningGameFolders } from './running-games'
import { findPackCopies, findWholeCopies, syncPackCopy } from './launcher-copies'
import { installMods } from './install-mods'
import { MODS_FOLDER } from './pack-folders'
import { isStampedWith, readSettingsStamp, sharePlayerSettings, stampSettings } from './player-settings'
import { unifyServerData } from './server-data'
import { shareJarStorage } from './shared-jars'
import { shareMarks } from './shared-marks'
import { listedNameOf } from '../session/minecraft/server-list'
import { untilAborted } from '../storage/until-aborted'
import { removeLanFiles } from '../session/lan/lan-world'
import { removeWorldLinks } from '../session/lan/lan-world-place'
import { createLocalModFinder, listLauncherModFolders } from './local-mod-finder'
import { saveLauncherProfile } from './launcher-profile'
import { installClientLoader, installForgeSilently, loaderVersionId, readForgeProfile } from './mod-loader'
import { saveCurseForgeInstance } from './curseforge-instance'
import { prismInstanceId, savePrismInstance } from './prism-instance'

// Nobody is in a match while the app waits for the host to open the world, so looking is cheap enough.
const WAITING_LOOKUP_INTERVAL_MS = 10_000
const SETTINGS_RETRY_MS = 30_000
const FORGE_PROFILE_TIMEOUT_MS = 120_000
// In the app's data folder and in the names of the instances it makes.
export const APP_FOLDER_MARK = 'glub-glub-'

export interface GroupModsDeps {
  repo: WorldRepo
  credentials: StorageCredentials
  serverDir: string
  minecraftDir: string
  prismDir: string
  curseForgeDir: string
  worldLocation: WorldLocation
  readMemberProfiles(): Promise<PlayerProfile[]>
  /** A game already open keeps the old mods until it is opened again. */
  onModsChanged(): void
}

export interface ModsRun {
  /** A background pass opens the Forge window only once; opening the server shows it again. */
  isRequested: boolean
  onProgress: ProgressListener
  signal: AbortSignal
}

/** Leaves this PC ready to play the group: game folder, mods, loader, launcher profile and Prism instance. */
export class GroupMods {
  private settingsRetry?: NodeJS.Timeout
  private sharing: Promise<void> = Promise.resolve()
  private isClosed = false
  private hasOpenedInstaller = false
  private isSharingJars = false
  private preparedPack?: ModPack
  private lanDirs: string[] = []
  private ownGameDirs: string[] = []

  constructor(private readonly deps: GroupModsDeps) {}

  close(): void {
    this.isClosed = true
    clearTimeout(this.settingsRetry)
  }

  /** Apart from the preparation: on a slow disk it takes minutes, and no server needs it to open. One at a time. */
  private startSharingSettings(gameDirs: string[], packSettings?: string): void {
    clearTimeout(this.settingsRetry)
    this.sharing = this.sharing.then(() => this.shareSettings(gameDirs, packSettings))
  }

  private retrySettings(gameDirs: string[], packSettings?: string): void {
    if (this.isClosed) return
    clearTimeout(this.settingsRetry)
    this.settingsRetry = setTimeout(() => this.startSharingSettings(gameDirs, packSettings), SETTINGS_RETRY_MS).unref()
  }

  /** The games that may open the group's world: one lacking a mod would erase its blocks. */
  get gameDirs(): string[] {
    return this.lanDirs
  }

  /**
   * Running games that can use the group's world, including one opened from an unusual folder after `prepare`.
   * `reachedDirs` are folders of games already reached, which their process may not tell.
   */
  async findOpenGames(reachedDirs: string[] = []): Promise<string[]> {
    if (!this.preparedPack) return []
    const record = join(dirname(syncPathsFor(this.deps.serverDir).game), GAME_FOLDERS_RECORD)
    // Writes the folder down, so the server list and the next preparation know it too.
    await listRunningGameFolders(record, WAITING_LOOKUP_INTERVAL_MS)
    // Of the app's folders only this group's count: another group's has its own world.
    const own = new Set(this.ownGameDirs.map((dir) => dir.toLowerCase()))
    const listed = (await listOpenGames()).flatMap(({ dir }) => (dir ? [dir] : []))
    const known = new Set(listed.map((dir) => resolve(dir).toLowerCase()))
    const unlisted = reachedDirs.filter((dir) => !known.has(resolve(dir).toLowerCase()))
    const open = [...listed, ...unlisted].filter((dir) => own.has(dir.toLowerCase()) || !dir.toLowerCase().includes(APP_FOLDER_MARK))
    return this.findReadyGames(this.preparedPack, open)
  }

  private async findReadyGames(pack: ModPack, gameDirs: string[]): Promise<string[]> {
    const whole = await findWholeCopies(pack, gameDirs.map((dir) => join(dir, MODS_FOLDER)))
    const ready = []
    for (const dir of whole.map((modsDir) => dirname(modsDir))) if (!(await isLoadedOutdated(dir, this.deps.prismDir))) ready.push(dir)
    return ready
  }

  /** For whoever plays from their own copy of the pack, in any launcher. */
  private async syncLauncherCopies(pack: ModPack, game: string, members: PlayerProfile[], signal: AbortSignal): Promise<{ hasChanged: boolean; gameDirs: string[] }> {
    let hasChanged = false
    const gameDirs: string[] = []
    try {
      const known = [...(await listLauncherModFolders()), ...(await listRunningGameFolders(join(dirname(game), GAME_FOLDERS_RECORD)))]
      // Windows paths come in any casing. The app's own folders, this group's or another's, are installed whole.
      const unique = [...new Map(known.map((folder) => [folder.toLowerCase(), folder])).values()]
      const folders = unique.filter((folder) => !folder.toLowerCase().includes(APP_FOLDER_MARK))
      for (const modsDir of await untilAborted(signal, findPackCopies(pack, folders))) {
        signal.throwIfAborted()
        gameDirs.push(dirname(modsDir))
        try {
          hasChanged = (await syncPackCopy(pack, join(game, MODS_FOLDER), modsDir)) || hasChanged
          await this.shareSkins(dirname(modsDir), members)
        } catch (error) {
          // A game left open holds its jars; the next pass tries again.
          console.warn('Instalação do launcher não atualizada', modsDir, error)
        }
      }
    } catch (error) {
      if (signal.aborted) throw error
      // These folders belong to the player, and trouble in one must not stop the app's own game from updating.
      console.warn('Instalações dos launchers não lidas', error)
    }
    return { hasChanged, gameDirs }
  }

  /** Keybinds and the like follow the player from one launcher to another. */
  private async shareSettings(gameDirs: string[], packSettings?: string): Promise<void> {
    if (this.isClosed) return
    try {
      const stamp = await readSettingsStamp(gameDirs, packSettings)
      if (await isStampedWith(stamp, gameDirs)) return
      const isDone = !(await isAnyGameRunning()) && (await timed('levar os ajustes aos outros launchers', () => this.copySettings(gameDirs)))
      if (isDone) await stampSettings(stamp, gameDirs)
      else this.retrySettings(gameDirs, packSettings)
    } catch (error) {
      console.warn('Ajustes de jogo não copiados entre os launchers', error)
    }
  }

  /** Answers whether it got to the end, with no game opened on the way. */
  private async copySettings(gameDirs: string[]): Promise<boolean> {
    let unifyError: unknown
    // Before the copy between launchers, so what is copied is already whole.
    await unifyServerData(gameDirs, listedNameOf(this.deps.repo)).catch((error: unknown) => (unifyError = error))
    const shouldPause = async () => this.isClosed || isAnyGameRunning()
    if (!(await sharePlayerSettings(gameDirs, shouldPause))) return false
    for (const dir of this.lanDirs) {
      if (await shouldPause()) return false
      await protectEntityTicks(dir, shouldPause)
    }
    if (await shouldPause()) return false
    // Both names the world may have in a game's saves.
    const world = basename(await this.deps.worldLocation.resolveWorldDir(this.deps.repo))
    await shareMarks(gameDirs, [world, `${world} (Glub Glub)`], listedNameOf(this.deps.repo))
    // The rest went well. Left without the stamp, all of it is tried again next time, but not in a loop.
    if (unifyError) throw new Error('Mapas e itens salvos não juntados', { cause: unifyError })
    return true
  }

  /**
   * Joins identical jars in the background: the first pass reads every jar, which must not hold up the server. One
   * pass at a time; one cut short leaves nothing the next does not clear. Only the app's own folders: a player's
   * launcher may write its jars in place, which would reach the others.
   */
  private shareJars(pack: ModPack, updatedDirs: string[]): void {
    if (this.isSharingJars) return
    this.isSharingJars = true
    const own = [...updatedDirs, this.deps.serverDir]
    const run = async (): Promise<void> => {
      if (await isAnyGameRunning()) return
      await shareJarStorage(pack.files, own, async () => this.isClosed || isAnyGameRunning()).catch((error: unknown) => console.warn('Mods repetidos não juntados', error))
    }
    void run().catch((error) => console.warn('Mods mantidos separados', error)).finally(() => (this.isSharingJars = false))
  }

  private async readMembers(): Promise<PlayerProfile[]> {
    try {
      return await this.deps.readMemberProfiles()
    } catch (error) {
      console.warn('Perfis dos membros não lidos', error)
      return []
    }
  }

  private async shareSkins(gameDir: string, members: PlayerProfile[]): Promise<void> {
    try {
      await writeMemberSkins(gameDir, members)
    } catch (error) {
      console.warn('Skins dos membros não atualizadas', error)
    }
  }

  async prepare({ isRequested, onProgress, signal }: ModsRun): Promise<void> {
    clearTimeout(this.settingsRetry)
    const { repo, credentials, serverDir, minecraftDir, prismDir, curseForgeDir, worldLocation } = this.deps
    const settings = await readGroupSettings(openGroupStorage(repo, credentials), signal)
    const pack = settings?.mods
    if (settings) assertSafeVersion(settings.minecraftVersion)
    await worldLocation.setModded(repo, Boolean(pack))
    this.preparedPack = pack
    if (!settings || !pack) {
      // A folder without mods, so LAN answers that this group cannot open it rather than asking to close the game.
      this.lanDirs = [dirname(syncPathsFor(serverDir).game)]
      return
    }
    const { minecraftVersion } = settings
    const { game } = syncPathsFor(serverDir)
    const findLocal = createLocalModFinder(await listLauncherModFolders())
    const hasGameChanged = await installMods(pack, game, { repo, credentials }, onProgress, signal, findLocal)
    const id = prismInstanceId(repo)
    const memoryMb = serverMemoryMb(totalmem())
    const members = await untilAborted(signal, this.readMembers())
    await this.shareSkins(game, members)
    const copies = await this.syncLauncherCopies(pack, game, members, signal)
    if (hasGameChanged || copies.hasChanged) this.deps.onModsChanged()
    const gameDirs = [game, ...copies.gameDirs]
    const officialFiles = await Promise.all(LAUNCHER_PROFILE_FILES.map((file) => pathExists(join(minecraftDir, file))))
    const hasOfficialLauncher = officialFiles.includes(true)
    let prismGame: string | undefined
    let curseForgeGame: string | undefined
    // Game copies this run could not update, which must not get the world.
    const failedCopies: string[] = []
    try {
      prismGame = await savePrismInstance(prismDir, { id, name: repo.name, minecraftVersion, pack, memoryMb })
      if (prismGame) {
        // Listed first: a game left open locks its jars, and it can still open the world to LAN.
        gameDirs.push(prismGame)
        // Copies, so whatever the player changes in Prism stays in Prism.
        await installMods(pack, prismGame, { repo, credentials }, onProgress, signal, createLocalModFinder([join(game, MODS_FOLDER)]))
        await this.shareSkins(prismGame, members)
      }
    } catch (error) {
      // A game left open in Prism locks its jars, which must not stop the server from opening.
      // The server needs no game, so none of them may stop it from opening.
      if (signal.aborted) throw error
      console.warn('Instância do Prism não atualizada', error)
      if (prismGame) failedCopies.push(prismGame)
    }
    try {
      curseForgeGame = await saveCurseForgeInstance(curseForgeDir, {
        id,
        name: repo.name,
        minecraftVersion,
        pack,
        memoryMb,
        packCopies: copies.gameDirs,
        // Reading the Forge installer needs no Java.
        readForgeProfile: () => readForgeProfile({ pack, minecraftVersion, javaExecutable: '', onProgress, signal: AbortSignal.any([signal, AbortSignal.timeout(FORGE_PROFILE_TIMEOUT_MS)]) }),
        installForge: (folder) =>
          installForgeSilently({ pack, minecraftVersion, javaExecutable: '', onProgress, signal }, folder, async () =>
            ensureJava((await fetchServerRelease(minecraftVersion, signal)).javaMajorVersion, onProgress, signal)
          )
      })
      if (curseForgeGame) {
        gameDirs.push(curseForgeGame)
        await installMods(pack, curseForgeGame, { repo, credentials }, onProgress, signal, createLocalModFinder([join(game, MODS_FOLDER)]))
        await this.shareSkins(curseForgeGame, members)
      }
    } catch (error) {
      // Its files are another program's, which must never stop the group from being played.
      if (signal.aborted) throw error
      console.warn('Perfil do CurseForge não atualizado', error)
      if (curseForgeGame) failedCopies.push(curseForgeGame)
    }
    const updatedDirs = gameDirs.filter((dir) => !failedCopies.includes(dir))
    this.ownGameDirs = gameDirs.filter((dir) => dir.toLowerCase().includes(APP_FOLDER_MARK))
    this.lanDirs = await untilAborted(signal, this.findReadyGames(pack, updatedDirs))
    await removeLanFiles(gameDirs)
    // A shortcut left by a power cut would open the world with no app looking after it.
    await removeWorldLinks(await worldLocation.resolveWorldDir(repo), gameDirs)
    this.startSharingSettings(gameDirs, pack.extras?.sha1)
    signal.throwIfAborted()
    this.shareJars(pack, updatedDirs.filter((dir) => dir === game || dir === prismGame || dir === curseForgeGame))
    // Without the official launcher there is nothing left to install into.
    if (!hasOfficialLauncher) return
    const { javaMajorVersion } = await fetchServerRelease(minecraftVersion, signal)
    const javaExecutable = await ensureJava(javaMajorVersion, onProgress, signal)
    if (isRequested || !this.hasOpenedInstaller) {
      this.hasOpenedInstaller = true
      await installClientLoader({ pack, minecraftVersion, javaExecutable, onProgress, signal }, minecraftDir)
    }
    await saveLauncherProfile(minecraftDir, {
      key: id,
      name: repo.name,
      gameDir: game,
      lastVersionId: loaderVersionId(pack, minecraftVersion),
      javaArgs: `-Xmx${memoryMb}M`
    })
  }
}
