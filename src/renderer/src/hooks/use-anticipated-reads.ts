import { useEffect } from 'react'
import { hostApi } from '../app/glub-glub-host'
import { INSTALLED_PACKS_KEY, LAUNCHERS_KEY, MINECRAFT_VERSIONS_KEY } from './cache-keys'
import { prefetch } from './loaded-cache'

/** Read while the first screen is up, so the ones after it open filled in. */
export function useAnticipatedReads(): void {
  useEffect(() => {
    prefetch(MINECRAFT_VERSIONS_KEY, () => hostApi.listMinecraftVersions())
    prefetch(INSTALLED_PACKS_KEY, () => hostApi.listInstalledPacks())
    prefetch(LAUNCHERS_KEY, () => hostApi.listLauncherShortcuts())
  }, [])
}
