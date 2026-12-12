import { totalmem } from 'node:os'
import type { WorldRepo } from '../../shared/contract'
import { GitHubClient, type GitHubCredentials } from '../github/client'
import { readGroupSettings } from '../group/group-settings'
import { serverMemoryMb } from '../session/minecraft/memory-budget'
import type { ProgressListener } from '../setup/download-file'
import { ensureJava } from '../setup/java-runtime'
import { fetchServerRelease } from '../setup/version-manifest'
import { syncPathsFor } from '../sync/sync-paths'
import type { WorldLocation } from '../world/world-location'
import { installMods } from './install-mods'
import { createLocalModFinder, listLauncherModFolders } from './local-mod-finder'
import { saveLauncherProfile } from './launcher-profile'
import { installClientLoader, loaderVersionId } from './mod-loader'

export interface GroupModsDeps {
  repo: WorldRepo
  credentials: GitHubCredentials
  serverDir: string
  minecraftDir: string
  worldLocation: WorldLocation
}

export interface ModsRun {
  /** A background pass opens the Forge window only once; opening the server shows it again. */
  isRequested: boolean
  onProgress: ProgressListener
  signal: AbortSignal
}

/** Leaves this PC ready to play the group: game folder, mods, loader and launcher profile. */
export class GroupMods {
  private hasOpenedInstaller = false

  constructor(private readonly deps: GroupModsDeps) {}

  async prepare({ isRequested, onProgress, signal }: ModsRun): Promise<void> {
    const { repo, credentials, serverDir, minecraftDir, worldLocation } = this.deps
    const settings = await readGroupSettings(GitHubClient.forRepo(repo, credentials))
    const pack = settings?.mods
    await worldLocation.setModded(repo, Boolean(pack))
    if (!settings || !pack) return
    const { minecraftVersion } = settings
    const { game } = syncPathsFor(serverDir)
    const findLocal = createLocalModFinder(await listLauncherModFolders())
    await installMods(pack, game, { repo, credentials }, onProgress, signal, findLocal)
    const { javaMajorVersion } = await fetchServerRelease(minecraftVersion, signal)
    const javaExecutable = await ensureJava(javaMajorVersion, onProgress, signal)
    if (isRequested || !this.hasOpenedInstaller) {
      this.hasOpenedInstaller = true
      await installClientLoader({ pack, minecraftVersion, javaExecutable, onProgress, signal }, minecraftDir)
    }
    await saveLauncherProfile(minecraftDir, {
      key: `glub-glub-${repo.owner}-${repo.name}`.toLowerCase(),
      name: repo.name,
      gameDir: game,
      lastVersionId: loaderVersionId(pack, minecraftVersion),
      javaArgs: `-Xmx${serverMemoryMb(totalmem())}M`
    })
  }
}
