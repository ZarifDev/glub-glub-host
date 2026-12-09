import { join } from 'node:path'
import type { GroupFolder, WorldRepo } from '../../shared/contract'
import { getServerDir } from '../app/app-paths'
import { WORLD_FOLDER } from '../group/repo-layout'
import { syncPathsFor } from './sync-paths'

export function resolveGroupFolder(repo: WorldRepo, folder: GroupFolder): string {
  const serverDir = getServerDir(repo)
  return folder === 'world' ? join(serverDir, WORLD_FOLDER) : syncPathsFor(serverDir).backups
}
