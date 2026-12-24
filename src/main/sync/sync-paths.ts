import { join } from 'node:path'
import { SETTINGS_FILE, WORLD_FOLDER } from '../group/repo-layout'
import { isSafeRelativePath } from '../storage/safe-path'
import { PARTIAL_FILE_SUFFIX } from '../storage/stored-file'
import { SESSION_LOCK_FILE } from '../world/world-files'

/** App-private state lives inside the server folder but never travels to the repository. */
const APP_STATE_FOLDER = '.glub-glub-host'
// What travels is listed, not what stays: mods create caches of any name in the server folder.
const SHARED_ROOT_ENTRIES = new Set([WORLD_FOLDER, SETTINGS_FILE, 'server.properties', 'server-icon.png', 'ops.json',
  'whitelist.json', 'banned-players.json', 'banned-ips.json', 'usercache.json'])
const IGNORED_FILE_NAMES = new Set([SESSION_LOCK_FILE])
// Minecraft saves through temporary files (level1234.dat, <uuid>-1234.dat, *.tmp) and renames them over the real one.
// The player pattern needs the whole UUID: its last group alone can be all digits, and that file must travel.
const TEMPORARY_FILE_PATTERN = /^level\d+\.dat$|^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}-\d+\.dat$|\.tmp$|\.dat_new$/

export interface SyncPaths {
  syncState: string
  hashCache: string
  /** What the regions in sync are made of. */
  sectorMaps: string
  staging: string
  backups: string
  /** Game folder of a group with mods: its own mods, settings and saves. */
  game: string
  /** Mods that crashed the server on this PC. */
  rejectedMods: string
  pendingMods: string
  pickedServerMods: string
  /** How the player's settings were when every launcher last had the same. */
  sharedSettings: string
}

export function isIgnoredPath(repoPath: string): boolean {
  const segments = repoPath.split('/')
  const fileName = segments[segments.length - 1]
  return !isSafeRelativePath(repoPath) || !SHARED_ROOT_ENTRIES.has(segments[0]) || IGNORED_FILE_NAMES.has(fileName) || fileName.endsWith(PARTIAL_FILE_SUFFIX) || TEMPORARY_FILE_PATTERN.test(fileName)
}

export function syncPathsFor(serverDir: string): SyncPaths {
  const stateDir = join(serverDir, APP_STATE_FOLDER)
  return {
    syncState: join(stateDir, 'sync-state.json'),
    hashCache: join(stateDir, 'hash-cache.json'),
    sectorMaps: join(stateDir, 'sector-maps.bin'),
    staging: join(stateDir, 'staging'),
    backups: join(stateDir, 'backups'),
    game: join(stateDir, 'game'),
    rejectedMods: join(stateDir, 'rejected-mods.json'),
    pendingMods: join(stateDir, 'pending-mods.json'),
    pickedServerMods: join(stateDir, 'picked-server-mods.json'),
    sharedSettings: join(stateDir, 'shared-settings.json')
  }
}
