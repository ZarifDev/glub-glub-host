import { execFile, spawn } from 'node:child_process'
import { readdir } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { promisify } from 'node:util'
import { app, nativeImage, shell } from 'electron'
import type { MinecraftLauncher } from '../../shared/contract'
import { isMissingFileError, pathExists } from '../storage/stored-file'

const execFileAsync = promisify(execFile)
const START_MENU = join('Microsoft', 'Windows', 'Start Menu', 'Programs')
const START_APP_TIMEOUT_MS = 8000
const APP_ID = /^[\w.!{}-]+$/
const MINECRAFT_STORE_LAUNCHER = /^Microsoft\.4297127D64EC6_/i
const START_APP_QUERY = [
  '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
  "$apps = @(Get-StartApps | Where-Object { $_.Name -match '^(Prism Launcher|PrismLauncher|CurseForge(?: Windows)?|Minecraft Launcher)$' -or $_.AppID -like 'Microsoft.4297127D64EC6_*' } | Select-Object Name, AppID)",
  "$minecraft = Get-AppxPackage -Name 'Microsoft.4297127D64EC6' | Select-Object -First 1",
  '$logo = $null',
  'if ($minecraft) {',
  '  $manifest = Get-AppxPackageManifest -Package $minecraft.PackageFullName',
  '  $visual = $manifest.SelectSingleNode("//*[local-name()=\'VisualElements\' and @Square44x44Logo]")',
  '  if ($visual) {',
  "    $path = Join-Path $minecraft.InstallLocation ($visual.GetAttribute('Square44x44Logo'))",
  '    $stem = [IO.Path]::GetFileNameWithoutExtension($path)',
  "    $logo = Get-ChildItem -LiteralPath (Split-Path -Parent $path) -Filter ($stem + '*.png') -File -ErrorAction SilentlyContinue |",
  "      Where-Object { $_.Name -notmatch 'contrast-(black|white)' } | Sort-Object { if ($_.Name -match 'targetsize-32') { 0 } else { 1 } } | Select-Object -First 1 -ExpandProperty FullName",
  '  }',
  '}',
  '@{ apps = $apps; minecraftIcon = $logo } | ConvertTo-Json -Compress'
].join('\n')

const LAUNCHER_NAMES: Record<MinecraftLauncher, RegExp> = {
  prism: /^prism\s?launcher$/i,
  curseforge: /^curseforge(?: windows)?$/i,
  minecraft: /^minecraft launcher$/i
}

export interface InstalledLauncher {
  launcher: MinecraftLauncher
  shortcut?: string
  executable?: string
  appId?: string
  imageFile?: string
}

interface RegisteredApps {
  apps?: { Name: string; AppID: string }[]
  minecraftIcon?: string
}

const KNOWN_LAUNCHERS = Object.keys(LAUNCHER_NAMES) as MinecraftLauncher[]

async function registeredApps(): Promise<RegisteredApps> {
  try {
    const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', START_APP_QUERY],
      { windowsHide: true, timeout: START_APP_TIMEOUT_MS })
    return JSON.parse(stdout.trim()) as RegisteredApps
  } catch (error) {
    console.warn('Aplicativos registrados no Windows não lidos', error)
    return {}
  }
}

async function startMenuShortcuts(root: string | undefined): Promise<string[]> {
  if (!root) return []
  try {
    const entries = await readdir(join(root, START_MENU), { withFileTypes: true, recursive: true })
    return entries.filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.lnk'))
      .map((entry) => join(entry.parentPath, entry.name))
  } catch (error) {
    if (!isMissingFileError(error)) console.warn('Atalhos do menu Iniciar não lidos', error)
    return []
  }
}

function executableLocations(launcher: MinecraftLauncher): string[] {
  const programs = [process.env['ProgramFiles'], process.env['ProgramFiles(x86)']].filter((path): path is string => Boolean(path))
  const local = process.env['LOCALAPPDATA']
  if (local) programs.push(join(local, 'Programs'))
  const relativePaths: Record<MinecraftLauncher, string[]> = {
    prism: [join('PrismLauncher', 'prismlauncher.exe'), join('Prism Launcher', 'prismlauncher.exe')],
    curseforge: [join('CurseForge Windows', 'CurseForge.exe'), join('CurseForge', 'CurseForge.exe')],
    minecraft: [join('Minecraft Launcher', 'MinecraftLauncher.exe')]
  }
  return programs.flatMap((root) => relativePaths[launcher].map((path) => join(root, path)))
}

async function findExecutable(launcher: MinecraftLauncher): Promise<string | undefined> {
  const candidates = executableLocations(launcher)
  const matches = await Promise.all(candidates.map(pathExists))
  return candidates[matches.indexOf(true)]
}

export async function listInstalledLaunchers(): Promise<InstalledLauncher[]> {
  if (process.platform !== 'win32') return []
  const [registered, userShortcuts, systemShortcuts] = await Promise.all([
    registeredApps(), startMenuShortcuts(app.getPath('appData')), startMenuShortcuts(process.env['ProgramData'])
  ])
  const shortcuts = [...userShortcuts, ...systemShortcuts]
  const installed = await Promise.all(KNOWN_LAUNCHERS.map(async (launcher) => {
    const names = LAUNCHER_NAMES[launcher]
    const appId = registered.apps?.find(({ Name, AppID }) => APP_ID.test(AppID) &&
      (names.test(Name) || (launcher === 'minecraft' && MINECRAFT_STORE_LAUNCHER.test(AppID))))?.AppID
    const shortcut = shortcuts.find((path) => names.test(basename(path).slice(0, -'.lnk'.length)))
    const executable = await findExecutable(launcher).catch((error: unknown) => {
      console.warn('Instalação do launcher não lida', launcher, error)
      return undefined
    })
    if (!appId && !shortcut && !executable) return undefined
    const imageFile = launcher === 'minecraft' ? registered.minecraftIcon : undefined
    return { launcher, appId, shortcut, executable, imageFile }
  }))
  return installed.filter((item) => item !== undefined)
}

export async function installedLauncherIcon({ executable, shortcut, imageFile }: InstalledLauncher): Promise<string | undefined> {
  if (imageFile) {
    const image = nativeImage.createFromPath(imageFile)
    if (!image.isEmpty()) return image.resize({ width: 32 }).toDataURL()
  }

  let shortcutIcon: string | undefined
  if (shortcut) {
    try {
      const { icon, target } = shell.readShortcutLink(shortcut)
      shortcutIcon = icon || target
    } catch (error) {
      console.warn('Ícone do atalho do launcher não lido', error)
    }
  }

  for (const path of new Set([shortcutIcon, executable, shortcut])) {
    if (!path) continue
    try {
      const icon = await app.getFileIcon(path, { size: 'normal' })
      if (!icon.isEmpty()) return icon.toDataURL()
    } catch (error) {
      console.warn('Ícone do launcher não lido', error)
    }
  }
  return undefined
}

export async function openInstalledLauncher({ appId, executable, shortcut }: InstalledLauncher): Promise<void> {
  for (const path of [shortcut, executable]) {
    if (!path) continue
    const error = await shell.openPath(path)
    if (!error) return
    console.warn('Atalho do launcher não abriu', error)
  }
  if (!appId) throw new Error('Não foi possível abrir o launcher.')
  await new Promise<void>((resolve, reject) => {
    const explorer = join(process.env['SystemRoot'] ?? 'C:\\Windows', 'explorer.exe')
    const child = spawn(explorer, [`shell:AppsFolder\\${appId}`], { detached: true, stdio: 'ignore' })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}
