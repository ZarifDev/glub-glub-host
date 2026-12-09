import { join } from 'node:path'
import { WORLD_FOLDER } from '../group/repo-layout'
import { listLocalFiles, type LocalFiles } from './local-files'

const WORLD_PREFIX = `${WORLD_FOLDER}/`

export const isWorldPath = (repoPath: string): boolean => repoPath.startsWith(WORLD_PREFIX)

/** The repository's world folder lives in the saves folder; everything else stays in the server folder. */
export interface WorldLayout {
  serverDir: string
  worldDir: string
}

export function localPathOf({ serverDir, worldDir }: WorldLayout, repoPath: string): string {
  if (isWorldPath(repoPath)) return join(worldDir, ...repoPath.slice(WORLD_PREFIX.length).split('/'))
  return join(serverDir, ...repoPath.split('/'))
}

export async function listLayoutFiles({ serverDir, worldDir }: WorldLayout): Promise<LocalFiles> {
  // A world left in the server folder by an older version must never be pushed over the real one.
  const serverFiles = [...(await listLocalFiles(serverDir))].filter(([repoPath]) => !isWorldPath(repoPath))
  return new Map([...serverFiles, ...(await listLocalFiles(worldDir, WORLD_PREFIX))])
}
