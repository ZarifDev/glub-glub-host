import { app } from 'electron'
import type { LauncherShortcut, MinecraftLauncher } from '../../shared/contract'
import { pickLauncher, readLauncherHistory } from './launcher-history'
import { startPack } from './start-pack'
import { installedLauncherIcon, listInstalledLaunchers, openInstalledLauncher, type InstalledLauncher } from './windows-launchers'

// Looking takes a PowerShell, asked at each return to the app in the middle of a match; one that fails to open is looked for again.
const INSTALLATION_CACHE_MS = 10 * 60_000
let installationCache: { expiresAt: number; result: ReturnType<typeof listInstalledLaunchers> } | undefined
const icons = new Map<MinecraftLauncher, Promise<string | undefined>>()

function installedLaunchers() {
  if (!installationCache || installationCache.expiresAt <= Date.now()) {
    installationCache = { expiresAt: Date.now() + INSTALLATION_CACHE_MS, result: listInstalledLaunchers() }
    icons.clear()
  }
  return installationCache.result
}

async function shortcutFor(installation: InstalledLauncher): Promise<LauncherShortcut> {
  const { launcher } = installation
  let icon = icons.get(launcher)
  if (!icon) {
    icon = installedLauncherIcon(installation).catch((error: unknown) => {
      console.warn('Ícone do launcher indisponível', launcher, error)
      return undefined
    })
    icons.set(launcher, icon)
  }
  return { launcher, iconUrl: await icon }
}

export async function listLauncherShortcuts(): Promise<LauncherShortcut[]> {
  const installed = await installedLaunchers()
  if (installed.length <= 1) return Promise.all(installed.map(shortcutFor))
  const history = await readLauncherHistory(app.getPath('appData')).catch((error: unknown) => {
    console.warn('Histórico dos launchers não lido', error)
    return {}
  })
  const preferred = pickLauncher(installed.map(({ launcher }) => launcher), history)
  const ordered = [...installed.filter(({ launcher }) => launcher === preferred), ...installed.filter(({ launcher }) => launcher !== preferred)]
  return Promise.all(ordered.map(shortcutFor))
}

/** `gameDirs` are the copies of the group's pack ready to play; the launcher starts its own, when it can. */
export async function openLauncher(launcher: MinecraftLauncher, gameDirs: string[]): Promise<void> {
  const installation = (await installedLaunchers()).find((item) => item.launcher === launcher)
  try {
    if (!installation) throw new Error('Launcher não encontrado neste PC.')
    if (!(await startPack(installation, gameDirs))) await openInstalledLauncher(installation)
  } catch (error) {
    installationCache = undefined
    throw error
  }
}
