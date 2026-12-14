import { copyFileAtomic, isZeroed, readFileIfExists } from '../storage/stored-file'
import { LEVEL_FILE } from '../world/world-files'
import { WORLD_FOLDER } from '../group/repo-layout'
import type { LocalFiles } from './local-files'

// What the game keeps beside level.dat and each player's file.
const PREVIOUS_VERSION_SUFFIX = '_old'

// Region files may rightly start with zeros; these never do.
const isNeverZeroed = (repoPath: string): boolean =>
  !repoPath.includes('/') || repoPath === `${WORLD_FOLDER}/${LEVEL_FILE}` || (repoPath.startsWith(`${WORLD_FOLDER}/playerdata/`) && repoPath.endsWith('.dat'))

/**
 * Puts back the game's previous version of each emptied file that has one, and answers the paths that have none,
 * which only the group's copy can replace.
 */
export async function repairFromPrevious(files: LocalFiles, pathOf: (repoPath: string) => string): Promise<Set<string>> {
  const unrepaired = new Set<string>()
  for (const [repoPath, file] of files) {
    if (!isNeverZeroed(repoPath) || !isZeroed(await file.read())) continue
    const path = pathOf(repoPath)
    const previous = await readFileIfExists(path + PREVIOUS_VERSION_SUFFIX)
    console.warn('Arquivo estragado, consertando', repoPath)
    if (previous && !isZeroed(previous)) await copyFileAtomic(path + PREVIOUS_VERSION_SUFFIX, path)
    else unrepaired.add(repoPath)
  }
  return unrepaired
}
