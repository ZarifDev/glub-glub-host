import { totalmem } from 'node:os'
import { join } from 'node:path'
import type { WorldRepo } from '../../shared/contract'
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
import { installMods } from './install-mods'
import { MODS_FOLDER } from './pack-folders'
import { createLocalModFinder, listLauncherModFolders } from './local-mod-finder'
import { saveLauncherProfile } from './launcher-profile'
import { installClientLoader, loaderVersionId } from './mod-loader'
import { prismInstanceId, savePrismInstance } from './prism-instance'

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

  constructor(private readonly deps: GroupModsDeps) {}

  private async shareSkins(gameDir: string): Promise<void> {
    try {
      await writeMemberSkins(gameDir, await this.deps.readMemberProfiles())
    } catch (error) {
      console.warn('Skins dos membros não atualizadas', error)
    }
  }

  async prepare({ isRequested, onProgress, signal }: ModsRun): Promise<void> {
    const { repo, credentials, serverDir, minecraftDir, prismDir, worldLocation } = this.deps
    const settings = await readGroupSettings(GitHubClient.forRepo(repo, credentials))
    const pack = settings?.mods
    await worldLocation.setModded(repo, Boolean(pack))
    if (!settings || !pack) return
    const { minecraftVersion } = settings
    const { game } = syncPathsFor(serverDir)
    const findLocal = createLocalModFinder(await listLauncherModFolders())
    if (await installMods(pack, game, { repo, credentials }, onProgress, signal, findLocal)) this.deps.onModsChanged()
    const id = prismInstanceId(repo)
    const memoryMb = serverMemoryMb(totalmem())
    await this.shareSkins(game)
    const officialFiles = await Promise.all(LAUNCHER_PROFILE_FILES.map((file) => pathExists(join(minecraftDir, file))))
    const hasOfficialLauncher = officialFiles.includes(true)
    try {
      const prismGame = await savePrismInstance(prismDir, { id, name: repo.name, minecraftVersion, pack, memoryMb })
      if (prismGame) {
        // Copies, so whatever the player changes in Prism stays in Prism.
        await installMods(pack, prismGame, { repo, credentials }, onProgress, signal, createLocalModFinder([join(game, MODS_FOLDER)]))
        await this.shareSkins(prismGame)
        // Forge's window needs the official launcher; someone who only has Prism is done here.
        if (!hasOfficialLauncher) return
      }
    } catch (error) {
      // A game left open in Prism locks its jars, which must not stop the server from opening.
      if (!hasOfficialLauncher || signal.aborted) throw error
      console.warn('Instância do Prism não atualizada', error)
    }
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
