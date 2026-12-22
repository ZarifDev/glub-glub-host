import type { Group } from '../../shared/contract'
import { openGroupStorage, type StorageCredentials } from '../group-storage/open-group-storage'
import { readGroupSettings } from '../group/group-settings'
import { canUseRelayMod } from '../setup/relay-mod'
import { cachedJavaMajor } from '../setup/server-jar'
import { isSafeVersion } from '../setup/version-manifest'
import type { RuntimeNeeds } from './app-cleanup'

/** Asked of each group itself. No groups, one that cannot be read or one without settings leaves the answer unknown. */
export async function readRuntimeNeeds(groups: Group[], credentialsFor: (group: Group) => Promise<StorageCredentials | undefined>, signal: AbortSignal): Promise<RuntimeNeeds | undefined> {
  if (groups.length === 0) return undefined
  const needs: RuntimeNeeds = { minecraftVersions: [], javaMajors: [], loaderBuilds: [], isRelayNeeded: false }
  try {
    for (const group of groups) {
      const credentials = await credentialsFor(group)
      const settings = credentials && (await readGroupSettings(openGroupStorage(group, credentials)))
      if (!settings) return undefined
      const { minecraftVersion, mods } = settings
      needs.minecraftVersions.push(minecraftVersion)
      if (signal.aborted || !isSafeVersion(minecraftVersion)) return undefined
      const java = await cachedJavaMajor(minecraftVersion)
      if (!java || !Number.isSafeInteger(java) || java < 1 || (mods && !mods.loaderVersion)) return undefined
      needs.javaMajors.push(java)
      if (mods) needs.loaderBuilds.push(`${minecraftVersion}-${mods.loaderVersion}`)
      if (mods && canUseRelayMod(mods, minecraftVersion)) needs.isRelayNeeded = true
    }
  } catch (error) {
    console.warn('Versões dos servidores não lidas; nada de versão será apagado', error)
    return undefined
  }
  return needs
}
