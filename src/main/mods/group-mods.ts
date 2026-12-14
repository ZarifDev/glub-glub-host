import { totalmem } from 'node:os'
import { dirname, join } from 'node:path'
import type { WorldRepo, ModPack } from '../../shared/contract'
import { GitHubClient, type GitHubCredentials } from '../github/client'
import { readGroupSettings } from '../group/group-settings'
import { serverMemoryMb } from '../session/minecraft/memory-budget'
import type { ProgressListener } from '../setup/download-file'
import { ensureJava } from '../setup/java-runtime'
import { fetchServerRelease } from '../setup/version-manifest'
import { pathExists } from '../storage/stored-file'
import { syncPathsFor } from '../sync/sync-paths'
import { LAUNCHER_PROFILE_FILES } from '../world/saves-dir'
import type { WorldLocation } from '../world/world-location'
import type { PlayerProfile } from '../group/player-profiles'
import { writeMemberSkins } from './member-skins'
import { GAME_FOLDERS_RECORD, isAnyGameRunning, listRunningGameFolders } from './running-games'
import { findPackCopies, findWholeCopies, syncPackCopy } from './launcher-copies'
import { installMods } from './install-mods'
import { MODS_FOLDER } from './pack-folders'
import { sharePlayerSettings } from './player-settings'
import { removeLanFiles } from '../session/lan/lan-world'
import { createLocalModFinder, listLauncherModFolders } from './local-mod-finder'
import { saveLauncherProfile } from './launcher-profile'
import { installClientLoader, loaderVersionId } from './mod-loader'
import { prismInstanceId, savePrismInstance } from './prism-instance'

// Nobody is in a match while the app waits for the host to open the world, so looking is cheap enough.
const WAITING_LOOKUP_INTERVAL_MS = 10_000
// In the app's data folder and in the names of the instances it makes.
export const APP_FOLDER_MARK = 'glub-glub-'

export interface GroupModsDeps {
  repo: WorldRepo
  credentials: GitHubCredentials
  serverDir: string
  minecraftDir: string
  prismDir: string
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
  private hasOpenedInstaller = false
  private preparedGameDirs: string[] = []
  private preparedPack?: ModPack

  constructor(private readonly deps: GroupModsDeps) {}

  get gameDirs(): string[] {
    return this.preparedGameDirs
  }

  /** Games that can use the group's world now, including one opened from an unusual folder after `prepare`. */
  async findOpenGames(): Promise<string[]> {
    if (!this.preparedPack) return []
    const record = join(dirname(syncPathsFor(this.deps.serverDir).game), GAME_FOLDERS_RECORD)
    const running = await listRunningGameFolders(record, WAITING_LOOKUP_INTERVAL_MS)
    const own = running.filter((folder) => !folder.toLowerCase().includes(APP_FOLDER_MARK))
    return (await findWholeCopies(this.preparedPack, own)).map((modsDir) => dirname(modsDir))
  }

  /** For whoever plays from their own copy of the pack, in any launcher. */
  private async syncLauncherCopies(pack: ModPack, game: string, members: PlayerProfile[]): Promise<{ hasChanged: boolean; gameDirs: string[] }> {
    let hasChanged = false
    const gameDirs: string[] = []
    try {
      const known = [...(await listLauncherModFolders()), ...(await listRunningGameFolders(join(dirname(game), GAME_FOLDERS_RECORD)))]
      // Windows paths come in any casing. The app's own folders, this group's or another's, are installed whole.
      const unique = [...new Map(known.map((folder) => [folder.toLowerCase(), folder])).values()]
      const folders = unique.filter((folder) => !folder.toLowerCase().includes(APP_FOLDER_MARK))
      for (const modsDir of await findPackCopies(pack, folders)) {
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
      // These folders belong to the player, and trouble in one must not stop the app's own game from updating.
      console.warn('Instalações dos launchers não lidas', error)
    }
    return { hasChanged, gameDirs }
  }

  /** Keybinds and the like follow the player from one launcher to another. */
  private async shareSettings(gameDirs: string[]): Promise<void> {
    try {
      if (!(await isAnyGameRunning())) await sharePlayerSettings(gameDirs)
    } catch (error) {
      console.warn('Ajustes de jogo não copiados entre os launchers', error)
    }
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
    const { repo, credentials, serverDir, minecraftDir, prismDir, worldLocation } = this.deps
    const settings = await readGroupSettings(GitHubClient.forRepo(repo, credentials))
    const pack = settings?.mods
    await worldLocation.setModded(repo, Boolean(pack))
    this.preparedPack = pack
    if (!settings || !pack) {
      this.preparedGameDirs = []
      return
    }
    const { minecraftVersion } = settings
    const { game } = syncPathsFor(serverDir)
    const findLocal = createLocalModFinder(await listLauncherModFolders())
    const hasGameChanged = await installMods(pack, game, { repo, credentials }, onProgress, signal, findLocal)
    const id = prismInstanceId(repo)
    const memoryMb = serverMemoryMb(totalmem())
    const members = await this.readMembers()
    await this.shareSkins(game, members)
    const copies = await this.syncLauncherCopies(pack, game, members)
    if (hasGameChanged || copies.hasChanged) this.deps.onModsChanged()
    const gameDirs = [game, ...copies.gameDirs]
    const officialFiles = await Promise.all(LAUNCHER_PROFILE_FILES.map((file) => pathExists(join(minecraftDir, file))))
    const hasOfficialLauncher = officialFiles.includes(true)
    let prismGame: string | undefined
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
      if (!hasOfficialLauncher || signal.aborted) throw error
      console.warn('Instância do Prism não atualizada', error)
    }
    this.preparedGameDirs = gameDirs
    await removeLanFiles(gameDirs)
    await this.shareSettings(gameDirs)
    // Forge's window needs the official launcher; someone who only has Prism is done here.
    if (!hasOfficialLauncher && prismGame) return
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
