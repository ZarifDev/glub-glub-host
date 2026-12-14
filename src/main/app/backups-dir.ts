import { join } from 'node:path'
import type { LocalSettings, WorldRepo } from '../../shared/contract'
import { syncPathsFor } from '../sync/sync-paths'
import { getServerDir } from './app-paths'

// Its own folders inside the chosen one, since old backups are deleted by the app.
const CHOSEN_FOLDER_SUBFOLDER = 'Glub Glub Backups'

export const defaultBackupsDir = (repo: WorldRepo): string => syncPathsFor(getServerDir(repo)).backups

export const backupsDirFor = ({ owner, name }: WorldRepo, { backupsDir }: LocalSettings): string =>
  backupsDir ? join(backupsDir, CHOSEN_FOLDER_SUBFOLDER, `${owner}-${name}`) : defaultBackupsDir({ owner, name })
