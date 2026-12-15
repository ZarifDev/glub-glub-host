import type { WorldRepo } from '../../shared/contract'
import { GitHubClient, type GitHubCredentials } from '../github/client'
import { readGroupSettings } from '../group/group-settings'
import { canUseRelayMod } from '../setup/relay-mod'
import { cachedJavaMajor } from '../setup/server-jar'
import type { RuntimeNeeds } from './app-cleanup'

/** Asked of each group itself. No groups, one that cannot be read or one without settings leaves the answer unknown. */
export async function readRuntimeNeeds(groups: WorldRepo[], credentials: GitHubCredentials, signal: AbortSignal): Promise<RuntimeNeeds | undefined> {
  if (groups.length === 0) return undefined
  const needs: RuntimeNeeds = { minecraftVersions: [], javaMajors: [], loaderBuilds: [], isRelayNeeded: false }
  try {
    for (const group of groups) {
      const settings = await readGroupSettings(GitHubClient.forRepo(group, credentials))
      if (!settings) return undefined
      const { minecraftVersion, mods } = settings
      needs.minecraftVersions.push(minecraftVersion)
      if (signal.aborted || !/^\d[\w.-]*$/.test(minecraftVersion)) return undefined
      const java = await cachedJavaMajor(minecraftVersion)
      if (!java || !Number.isSafeInteger(java) || java < 1 || (mods && !mods.loaderVersion)) return undefined
      needs.javaMajors.push(java)
      if (mods) needs.loaderBuilds.push(`${minecraftVersion}-${mods.loaderVersion}`)
      if (mods && canUseRelayMod(mods, minecraftVersion)) needs.isRelayNeeded = true
    }
  } catch (error) {
    console.warn('Versões dos grupos não lidas; nada de versão será apagado', error)
    return undefined
  }
  return needs
}
