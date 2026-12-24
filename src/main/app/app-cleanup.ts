import type { Stats } from 'node:fs'
import { lstat, readdir, rename, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { MIN_AGE_MS, WORK_MARKER } from '../storage/work-folder'
import { pruneSettingsBackups } from '../mods/settings-backups'
import { isMissingFileError, readJsonIfExists } from '../storage/stored-file'
import { hashFile } from '../setup/download-file'

/** What the groups on this PC still use. Unknown when any group could not be read, and then nothing tied to a version goes. */
export interface RuntimeNeeds {
  minecraftVersions: string[]
  javaMajors: number[]
  /** `<minecraft>-<loader>` of each group with mods. */
  loaderBuilds: string[]
  isRelayNeeded: boolean
}

export interface CleanupPlan {
  runtimeDir: string
  needs?: RuntimeNeeds
  /** The name of the LAN agent copy this version of the app uses; unknown keeps every copy. */
  lanAgentCopy?: string
  relayModFile: string
  /** Only while the updater has nothing of its own in progress. */
  updater?: { dir: string; appVersion: string }
  logsDir: string
  userDataDir: string
  /** The app's own folders, by what may be left in them. */
  modsDirs: string[]
  stateDirs: string[]
  gameDirs: string[]
  /** The system's temporary folder, where the app works on mods and downloads the Radmin installer. */
  tempDir: string
  /** Asked before each removal: a session, a game or an install starting stops the pass. */
  isBusy(): boolean
  now?: number
}

const REMOVING_SUFFIX = '.removing'
const LAN_NAMES_FILE = /^lan-names-(\d[\w.-]*?)-(?:vanilla|forge|neoforge|fabric|quilt)-[\da-f]{8}\.txt$/
const QUILT_SERVER_FOLDER = /^quilt-server-(\d[\w.-]*)$/
const JAVA_WORK_FOLDER = /^glub-glub-java-[a-zA-Z0-9]{6}(\.removing)?$/

const versionParts = (version: string): number[] => version.split('.').map(Number)

/** Whether `version` is the same as or older than `current`. */
function isNotNewer(version: string, current: string): boolean {
  const [a, b] = [versionParts(version), versionParts(current)]
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const [x = 0, y = 0] = [a[index], b[index]]
    if (x !== y) return x < y
  }
  return true
}

/** The runtime entries this app put there and no group needs any more. Anything else, or any doubt, stays. */
export function pickRuntimeLeftovers(names: string[], plan: Pick<CleanupPlan, 'needs' | 'lanAgentCopy' | 'relayModFile'>): string[] {
  const { needs, lanAgentCopy, relayModFile } = plan
  const isStale = (name: string): boolean => {
    if (JAVA_WORK_FOLDER.test(name)) return true
    if (/^glub-lan-agent-[\da-f]{8}\.jar$/.test(name)) return lanAgentCopy !== undefined && name !== lanAgentCopy
    // What an installer writes beside itself, and what a download, an extraction or a removal left halfway.
    if (/^(neo)?forge-[\w.-]+-installer\.jar\.log$/.test(name)) return true
    if (/^(java-\d+(\.extracting)?|easytier-\d+(\.\d+)+)\.removing$/.test(name)) return true
    if (/^(java-\d+\.zip|(?:server|(?:neo)?forge|fabric-server|quilt)-[\w.-]+\.jar|version-manifest\.json)\.partial$/.test(name)) return true
    if (/^java-\d+\.(zip|extracting)$/.test(name)) return true
    // Older versions of the app ran their own network with it.
    if (/^easytier-\d+(\.\d+)+$/.test(name)) return true
    if (!needs) return false
    const server = /^server-(\d[\w.-]*?)\.jar(\.release\.json)?$/.exec(name)
    if (server) return !needs.minecraftVersions.includes(server[1])
    const java = /^java-(\d+)$/.exec(name)
    if (java) return !needs.javaMajors.includes(Number(java[1]))
    const names = LAN_NAMES_FILE.exec(name)
    if (names) return !needs.minecraftVersions.includes(names[1])
    const loader = /^(?:(?:neo)?forge-(\d[\w.-]*)-installer|fabric-server-(\d[\w.-]*))\.jar$/.exec(name) ?? QUILT_SERVER_FOLDER.exec(name)
    if (loader) return !needs.loaderBuilds.includes(loader[1] ?? loader[2])
    if (name === relayModFile) return !needs.isRelayNeeded
    return false
  }
  return names.filter(isStale)
}

async function isDirectory(path: string): Promise<boolean> {
  return lstat(path).then((entry) => entry.isDirectory() && !entry.isSymbolicLink(), () => false)
}

async function listNames(dir: string): Promise<string[]> {
  if (!(await isDirectory(dir))) return []
  return readdir(dir).catch(() => [])
}

/**
 * The updater's download of a version already installed. Its `installer.exe` and `current.blockmap` stay: the next
 * update downloads only what changed from them.
 */
async function findPendingInstaller({ dir, appVersion }: NonNullable<CleanupPlan['updater']>): Promise<string | undefined> {
  const folder = join(dir, 'pending')
  if (!(await isDirectory(dir)) || !(await isDirectory(folder))) return undefined
  const pending = await readJsonIfExists<{ fileName?: string }>(join(folder, 'update-info.json')).catch(() => undefined)
  if (typeof pending?.fileName !== 'string') return undefined
  const version = /^GlubGlubHost-Setup-(\d+\.\d+\.\d+)\.exe$/.exec(pending.fileName)?.[1]
  if (!version || !isNotNewer(version, appVersion)) return undefined
  return join(folder, pending.fileName)
}

function isUnchangedFile(before: Stats, after: Stats): boolean {
  return after.isFile() && before.dev === after.dev && before.ino === after.ino &&
    before.size === after.size && before.mtimeMs === after.mtimeMs && before.ctimeMs === after.ctimeMs
}

export async function discardInstalledDuplicate(
  updater: NonNullable<CleanupPlan['updater']>,
  plan?: Pick<CleanupPlan, 'isBusy' | 'now'>
): Promise<string | undefined> {
  const pending = await findPendingInstaller(updater)
  if (!pending || plan?.isBusy()) return undefined
  const isCurrent = basename(pending) === `GlubGlubHost-Setup-${updater.appVersion}.exe`
  if (!isCurrent && !plan) return undefined
  const installed = join(updater.dir, 'installer.exe')
  try {
    const [copy, base] = await Promise.all([lstat(pending), lstat(installed)])
    if (!copy.isFile() || !base.isFile() || !base.size || copy.size !== base.size) return undefined
    if (plan && (plan.now ?? Date.now()) - Math.max(copy.birthtimeMs, copy.mtimeMs) < MIN_AGE_MS) return undefined
    const [digest, expected] = await Promise.all([hashFile(pending, 'sha256'), hashFile(installed, 'sha256')])
    if (!digest || digest !== expected || (await findPendingInstaller(updater)) !== pending) return undefined
    const [current, retained] = await Promise.all([lstat(pending), lstat(installed)])
    if (!isUnchangedFile(copy, current) || !isUnchangedFile(base, retained) || plan?.isBusy()) return undefined
    await rm(pending)
    return pending
  } catch (error) {
    if (!isMissingFileError(error)) throw error
    return undefined
  }
}

/** Names the app leaves when a copy is cut short, by the kind of folder. */
const LEFTOVER_IN = {
  mods: /\.jar\.(partial|glub-link)$/,
  state: /^(hash-cache|rejected-mods|picked-server-mods)\.json\.(partial|damaged)$/,
  // The game folder also holds what mods write: only the app's own names.
  game: /^glub-glub-(mods\.json\.(partial|damaged)|extras\.zip(\.partial)?)$/,
  // Work folders of mod lists and packs, and the Radmin installer once run. Not the tunnel's key, nor a world
  // snapshot being brought down (`glub-snapshot-`).
  temp: /^glub-glub-(add|remove|jar|curseforge|download|mods|radmin|snapshot)-[a-zA-Z0-9]{6}(\.removing)?$/
}

async function pickFolderLeftovers(plan: CleanupPlan): Promise<string[]> {
  const found: string[] = []
  const kinds = [[plan.modsDirs, LEFTOVER_IN.mods], [plan.stateDirs, LEFTOVER_IN.state], [plan.gameDirs, LEFTOVER_IN.game], [[plan.tempDir], LEFTOVER_IN.temp]] as const
  for (const [dirs, pattern] of kinds) {
    for (const dir of dirs) for (const name of await listNames(dir)) if (pattern.test(name)) found.push(join(dir, name))
  }
  return found
}

const ageOf = async (path: string, now: number): Promise<number | undefined> => {
  const found = await lstat(path).catch(() => undefined)
  if (found?.isSymbolicLink()) return undefined
  return found && now - Math.max(found.birthtimeMs || 0, found.mtimeMs)
}

async function canDiscardTree(dir: string, plan: CleanupPlan): Promise<boolean> {
  for (const name of await readdir(dir)) {
    if (plan.isBusy() || /^(level\.dat(_old)?|playerdata|saves|backups)$/i.test(name)) return false
    const path = join(dir, name)
    const item = await lstat(path)
    if ((plan.now ?? Date.now()) - Math.max(item.birthtimeMs, item.mtimeMs) < MIN_AGE_MS) return false
    if (item.isDirectory() ? !(await canDiscardTree(path, plan)) : !item.isFile()) return false
  }
  return true
}

async function remove(path: string, plan: CleanupPlan): Promise<boolean> {
  if (!(await isDirectory(dirname(path)))) return false
  const item = await lstat(path)
  if (item.isSymbolicLink() || plan.isBusy()) return false
  if ((plan.now ?? Date.now()) - Math.max(item.birthtimeMs, item.mtimeMs) < MIN_AGE_MS) return false
  const directory = path.endsWith(REMOVING_SUFFIX) ? path.slice(0, -REMOVING_SUFFIX.length) : path
  const isWorkFolder = dirname(directory) === plan.tempDir || (dirname(directory) === plan.runtimeDir && JAVA_WORK_FOLDER.test(basename(directory)))
  const isRuntimeFolder = /^(java-\d+(\.extracting)?|easytier-\d+(\.\d+)+)$/.test(basename(directory)) || QUILT_SERVER_FOLDER.test(basename(directory))
  const folderExpected = isWorkFolder || (isRuntimeFolder && dirname(directory) === plan.runtimeDir)
  if (!item.isDirectory()) {
    if (!item.isFile() || folderExpected || path !== directory) return false
    await rm(path)
    return true
  }
  if (!folderExpected) return false
  if (isWorkFolder && !(await lstat(join(path, WORK_MARKER)).catch(() => undefined))?.isFile()) return false
  if (!(await canDiscardTree(path, plan))) return false
  if (plan.isBusy()) return false
  const aside = path.endsWith(REMOVING_SUFFIX) ? path : path + REMOVING_SUFFIX
  if (aside !== path) {
    if (await lstat(aside).then(() => true, (error) => error.code !== 'ENOENT')) return false
    if (plan.isBusy()) return false
    await rename(path, aside)
  }
  await rm(aside, { recursive: true })
  return true
}

/**
 * Removes what the app made and no longer needs: copies of older versions, what operations cut short left and
 * caches of things already installed. Preserves world backups and distinct versions of player settings.
 * Answers what went.
 */
export async function cleanApp(plan: CleanupPlan): Promise<string[]> {
  const now = plan.now ?? Date.now()
  if (plan.isBusy()) return []
  const runtime = pickRuntimeLeftovers(await listNames(plan.runtimeDir), plan).map((name) => join(plan.runtimeDir, name))
  const candidates = [
    ...runtime,
    join(plan.logsDir, 'easytier.log'),
    join(plan.userDataDir, 'network.pid'),
    ...(await pickFolderLeftovers(plan))
  ]
  const removed: string[] = []
  // What a pass cut short left aside goes first, so the rename that follows has its name free.
  for (const path of candidates.flatMap((candidate) => (candidate.endsWith(REMOVING_SUFFIX) ? [candidate] : [candidate + REMOVING_SUFFIX, candidate]))) {
    if (plan.isBusy()) break
    const age = await ageOf(path, now)
    if (age === undefined || age < MIN_AGE_MS) continue
    try {
      if (await remove(path, plan)) removed.push(path)
    } catch (error) {
      console.warn('Sobra do app não apagada', basename(path), error)
    }
  }
  if (plan.updater && !plan.isBusy()) {
    const duplicate = await discardInstalledDuplicate(plan.updater, plan).catch((error) => console.warn('Instalador anterior mantido', error))
    if (duplicate) removed.push(duplicate)
  }
  for (const dir of plan.gameDirs) {
    if (plan.isBusy()) break
    if (await isDirectory(dir)) removed.push(...await pruneSettingsBackups(dir, now, plan.isBusy))
  }
  return removed
}
