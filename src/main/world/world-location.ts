import { join } from 'node:path'
import type { Group, WorldRepo } from '../../shared/contract'
import { RecoverableError } from '../../shared/describe-error'
import { isSameRepo } from '../../shared/world-repo'
import type { ProfileStore } from '../account/profile-store'
import { getServerDir } from '../app/app-paths'
import { WORLD_FOLDER } from '../group/repo-layout'
import { pathExists } from '../storage/stored-file'
import { moveFolder } from './move-folder'
import { pickWorldFolderName } from './world-folder-name'

const NO_MINECRAFT_FOLDER_MESSAGE = 'Pasta do Minecraft não encontrada'
const UNKNOWN_GROUP_MESSAGE = 'Grupo não encontrado'

export interface WorldLocationDeps {
  profiles: ProfileStore
  detectSavesDir(): Promise<string | undefined>
}

/** Places each group's world in the Minecraft saves folder, where singleplayer also sees it. */
export class WorldLocation {
  constructor(private readonly deps: WorldLocationDeps) {}

  /** The configured folder, or the detected one, which is then saved so the settings show it. */
  async findSavesDir(): Promise<string | undefined> {
    const { profiles, detectSavesDir } = this.deps
    const { settings } = await profiles.load()
    if (settings.savesDir) return settings.savesDir
    const detected = await detectSavesDir()
    if (!detected) return undefined
    await profiles.update((profile) => ({ ...profile, settings: { ...profile.settings, savesDir: profile.settings.savesDir ?? detected } }))
    return detected
  }

  async requireSavesDir(): Promise<string> {
    const savesDir = await this.findSavesDir()
    if (!savesDir) throw new RecoverableError(NO_MINECRAFT_FOLDER_MESSAGE, 'choose-minecraft-folder')
    return savesDir
  }

  async resolveWorldDir(repo: WorldRepo): Promise<string> {
    const savesDir = await this.requireSavesDir()
    const group = (await this.deps.profiles.load()).groups.find((known) => isSameRepo(known, repo))
    if (!group) throw new Error(UNKNOWN_GROUP_MESSAGE)
    const worldDir = join(savesDir, group.worldFolder ?? (await this.assignFolder(group, savesDir)))
    await moveLegacyWorld(repo, worldDir)
    return worldDir
  }

  private async assignFolder(group: Group, savesDir: string): Promise<string> {
    const { profiles } = this.deps
    const recorded = new Set((await profiles.load()).groups.flatMap((known) => known.worldFolder?.toLowerCase() ?? []))
    const folder = await pickWorldFolderName(
      group.name,
      async (candidate) => recorded.has(candidate.toLowerCase()) || (await pathExists(join(savesDir, candidate)))
    )
    await profiles.update((profile) => ({
      ...profile,
      groups: profile.groups.map((known) => (isSameRepo(known, group) ? { ...known, worldFolder: folder } : known))
    }))
    return folder
  }
}

/** Versions before the saves folder kept the world inside the server folder. */
async function moveLegacyWorld(repo: WorldRepo, worldDir: string): Promise<void> {
  const legacyDir = join(getServerDir(repo), WORLD_FOLDER)
  if (!(await pathExists(legacyDir))) return
  if (await pathExists(worldDir)) return console.warn('Mundo antigo mantido, o destino já existe', legacyDir)
  await moveFolder(legacyDir, worldDir)
}
