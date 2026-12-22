import { spawn } from 'node:child_process'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { app, shell } from 'electron'
import type { MinecraftLauncher } from '../../shared/contract'
import { CURSEFORGE_DATA_FOLDER, CURSEFORGE_PROFILE_FILE, findCurseForgeInstances } from '../mods/curseforge-instance'
import { findInstancesFolder, PRISM_DATA_FOLDER } from '../mods/prism-instance'
import { listOpenGames } from '../mods/running-games'
import { findLastPlayedGame } from '../session/lan/lan-world-place'
import { folderKey } from '../storage/folder-key'
import { readJsonIfExists } from '../storage/stored-file'
import type { InstalledLauncher } from './windows-launchers'

const CURSEFORGE_PROTOCOL = 'curseforge://'
const PROFILE_ID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i
// A launcher takes this long to show the game it was asked for, and a second click must not start another.
const STARTING_MS = 60_000

interface CurseForgeProfile {
  guid?: string
  gameTypeID?: number
}

const startedAt = new Map<string, number>()

/** The folder's name inside `instances`, for a game that lives there. */
function instanceNameOf(instances: string, gameDir: string): string | undefined {
  const inside = relative(folderKey(instances), folderKey(gameDir))
  if (!inside || inside.startsWith('..') || isAbsolute(inside)) return undefined
  // Taken from the path as written: a launcher may tell names apart by casing.
  return relative(resolve(instances), resolve(gameDir)).split(sep)[0]
}

async function instancesOf(launcher: MinecraftLauncher): Promise<string | undefined> {
  const appData = app.getPath('appData')
  if (launcher === 'prism') return findInstancesFolder(join(appData, PRISM_DATA_FOLDER))
  if (launcher === 'curseforge') return findCurseForgeInstances(join(appData, CURSEFORGE_DATA_FOLDER))
  // The official launcher takes no request to start a profile.
  return undefined
}

function prismExecutable({ executable, shortcut }: InstalledLauncher): string | undefined {
  if (executable) return executable
  const target = shortcut && shell.readShortcutLink(shortcut).target
  return target && /prismlauncher\.exe$/i.test(target) ? target : undefined
}

async function startInPrism(installation: InstalledLauncher, instanceName: string): Promise<boolean> {
  const executable = prismExecutable(installation)
  if (!executable) return false
  await new Promise<void>((done, fail) => {
    const child = spawn(executable, ['--launch', instanceName], { detached: true, stdio: 'ignore' })
    child.once('error', fail)
    child.once('spawn', () => {
      child.unref()
      done()
    })
  })
  return true
}

async function startInCurseForge(profileDir: string): Promise<boolean> {
  // Without CurseForge answering for it, Windows would ask the player what to open the link with.
  if (!app.getApplicationNameForProtocol(CURSEFORGE_PROTOCOL)) return false
  const profile = await readJsonIfExists<CurseForgeProfile>(join(profileDir, CURSEFORGE_PROFILE_FILE))
  if (!profile?.guid || !PROFILE_ID.test(profile.guid) || !Number.isInteger(profile.gameTypeID)) return false
  await shell.openExternal(`${CURSEFORGE_PROTOCOL}launch-game?instanceId=${profile.guid}&gameId=${profile.gameTypeID}`)
  return true
}

/**
 * Starts the group's pack in the launcher, in the copy played last. Answers false when only the launcher can be
 * opened: it has no copy ready, takes no such request, or the game is already open or on its way.
 */
export async function startPack(installation: InstalledLauncher, gameDirs: string[]): Promise<boolean> {
  const { launcher } = installation
  const instances = await instancesOf(launcher)
  if (!instances) return false
  const gameDir = await findLastPlayedGame(gameDirs.filter((dir) => instanceNameOf(instances, dir)))
  const instanceName = gameDir && instanceNameOf(instances, gameDir)
  if (!gameDir || !instanceName) return false
  const key = folderKey(gameDir)
  if (Date.now() - (startedAt.get(key) ?? 0) < STARTING_MS) return false
  startedAt.set(key, Date.now())
  try {
    if ((await listOpenGames()).some(({ dir }) => dir && folderKey(dir) === key)) return false
    if (launcher === 'prism' ? await startInPrism(installation, instanceName) : await startInCurseForge(join(instances, instanceName))) return true
  } catch (error) {
    console.warn('Modpack não iniciado pelo launcher', launcher, error)
  }
  startedAt.delete(key)
  return false
}
