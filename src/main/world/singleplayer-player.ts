import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { readFileIfExists, writeFileAtomic } from '../storage/stored-file'
import { detachPlayer, forgetSingleplayerOwner } from './level-player-tag'
import { LEVEL_FILE } from './world-files'

const PLAYER_DATA_FOLDER = 'playerdata'

/**
 * Files to rewrite, by path inside the world, so nobody opening it in singleplayer gets another player's
 * inventory and saves it over their own. Before 26.1 level.dat carries that player and it moves to its own
 * file; since 26.1 it only points to the player's file, and the pointer goes.
 */
export async function readSharedPlayerChanges(worldDir: string): Promise<Map<string, Buffer>> {
  const changes = new Map<string, Buffer>()
  const stored = await readFileIfExists(join(worldDir, LEVEL_FILE))
  if (!stored) return changes
  const level = gunzipSync(stored)
  const detached = detachPlayer(level)
  // The player file goes first, so the progress is never in neither place.
  if (detached) changes.set(`${PLAYER_DATA_FOLDER}/${detached.uuid}.dat`, gzipSync(detached.player))
  const shared = detached?.level ?? forgetSingleplayerOwner(level)
  if (shared) changes.set(LEVEL_FILE, gzipSync(shared))
  return changes
}

export async function moveSingleplayerPlayer(worldDir: string): Promise<void> {
  for (const [path, content] of await readSharedPlayerChanges(worldDir)) await writeFileAtomic(join(worldDir, path), content)
}
