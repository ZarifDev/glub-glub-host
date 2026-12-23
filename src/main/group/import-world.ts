import type { GroupStorage } from '../group-storage/group-storage'
import { HashCache } from '../sync/hash-cache'
import { inMemoryFile, listLocalFiles } from '../sync/local-files'
import { SectorMaps } from '../sync/sector-maps'
import { pushFiles } from '../sync/push-files'
import type { SyncListener } from '../sync/transfer-progress'
import { readSharedPlayerChanges } from '../world/singleplayer-player'
import { SETTINGS_FILE, WORLD_FOLDER } from './repo-layout'

const IMPORT_COMMIT_MESSAGE = 'Mundo importado'
const IMPORT_AUTHOR = 'Glub Glub Host'

const IMPORT_LISTENER: SyncListener = {
  onProgress: () => undefined,
  onRateLimitWait: () => console.info('Importação aguardando a nuvem')
}

/** Replaces the world branch, expected at `baseCommit`, with the folder's world and the group settings. */
export async function importWorld(
  storage: GroupStorage,
  worldFolder: string,
  settingsContent: Buffer,
  baseCommit: string | undefined,
  signal: AbortSignal
): Promise<void> {
  const files = await listLocalFiles(worldFolder, { repoPrefix: `${WORLD_FOLDER}/` })
  // Changed in memory: the folder the player picked stays untouched.
  for (const [path, content] of await readSharedPlayerChanges(worldFolder)) files.set(`${WORLD_FOLDER}/${path}`, inMemoryFile(content))
  files.set(SETTINGS_FILE, inMemoryFile(settingsContent))
  await pushFiles({ storage, files, cache: new HashCache(), sectorMaps: new SectorMaps(), baseCommit, message: IMPORT_COMMIT_MESSAGE, authorName: IMPORT_AUTHOR, listener: IMPORT_LISTENER, signal })
}
