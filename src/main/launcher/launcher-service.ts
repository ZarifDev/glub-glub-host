import { app } from 'electron'
import type { LauncherShortcut, MinecraftLauncher } from '../../shared/contract'
import { readKnownLaunchers, saveKnownLaunchers } from './known-launchers'
import { pickLauncher, readLauncherHistory } from './launcher-history'
import { startPack } from './start-pack'
import { installedLauncherIcon, listInstalledLaunchers, openInstalledLauncher, type InstalledLauncher } from './windows-launchers'

// Looking takes a PowerShell, asked at each return to the app in the middle of a match; one that fails to open is looked for again.
const LOOK_INTERVAL_MS = 10 * 60_000
let installations: { lookedAt: number; found: Promise<InstalledLauncher[]> } | undefined
const icons = new Map<MinecraftLauncher, Promise<string | undefined>>()

/** Only the first look is waited for: after that the ones known serve while the PC is looked at again. */
function installedLaunchers(): Promise<InstalledLauncher[]> {
  const known = installations
  if (known && Date.now() - known.lookedAt < LOOK_INTERVAL_MS) return known.found
  const looking = { lookedAt: Date.now(), found: listInstalledLaunchers() }
  if (!known) {
    installations = looking
    icons.clear()
    return looking.found
  }
  known.lookedAt = looking.lookedAt
  looking.found.then(
    () => {
      if (installations !== known) return
      installations = looking
      icons.clear()
    },
    (error: unknown) => console.warn('Launchers não procurados de novo', error)
  )
  return known.found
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

/** Whether this run of the app already looked, and not only remembers. */
let hasLooked = false

/** At once with the ones of last time, while the PC is looked at behind; whoever asks again gets what was found. */
export async function listLauncherShortcuts(): Promise<LauncherShortcut[]> {
  const looking = findShortcuts()
  if (hasLooked) return looking
  // It may fail with nobody waiting for it yet.
  looking.catch((error: unknown) => console.warn('Launchers não procurados', error))
  const known = await readKnownLaunchers().catch((error: unknown) => void console.warn('Launchers conhecidos não lidos', error))
  return known?.length ? known : looking
}

async function findShortcuts(): Promise<LauncherShortcut[]> {
  const found = await orderShortcuts()
  if (!hasLooked) await saveKnownLaunchers(found).catch((error: unknown) => console.warn('Launchers conhecidos não guardados', error))
  hasLooked = true
  return found
}

async function orderShortcuts(): Promise<LauncherShortcut[]> {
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
    installations = undefined
    throw error
  }
}
