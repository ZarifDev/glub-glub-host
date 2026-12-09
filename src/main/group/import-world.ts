import type { GitHubClient } from '../github/client'
import { readBranchHead } from '../github/git-data'
import { HashCache } from '../sync/hash-cache'
import { inMemoryFile, listLocalFiles } from '../sync/local-files'
import { pushFiles, type SyncListener } from '../sync/world-sync'
import { SETTINGS_FILE, WORLD_BRANCH, WORLD_FOLDER } from './repo-layout'

const IMPORT_COMMIT_MESSAGE = 'Mundo importado'

const IMPORT_LISTENER: SyncListener = {
  onProgress: () => undefined,
  onRateLimitWait: () => console.info('Importação aguardando o GitHub')
}

/** Replaces the world branch with the folder's world and the group settings. */
export async function importWorld(client: GitHubClient, worldFolder: string, settingsContent: Buffer, signal: AbortSignal): Promise<void> {
  const files = await listLocalFiles(worldFolder, `${WORLD_FOLDER}/`)
  files.set(SETTINGS_FILE, inMemoryFile(settingsContent))
  const baseCommit = await readBranchHead(client, WORLD_BRANCH, signal)
  await pushFiles({ client, files, cache: new HashCache(), baseCommit, message: IMPORT_COMMIT_MESSAGE, listener: IMPORT_LISTENER, signal })
}
