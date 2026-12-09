import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { readFileIfExists, writeFileAtomic } from '../storage/stored-file'
import { detachPlayer } from './level-player-tag'
import { LEVEL_FILE } from './world-files'

// Before 26.1 the singleplayer player lives in level.dat and overrides playerdata; 26.1 stores only its UUID.
const PLAYER_DATA_FOLDER = 'playerdata'

/**
 * level.dat's Player tag wins over playerdata for whoever opens the world in singleplayer, so a friend
 * would load the last singleplayer player's inventory and then save it over their own. Moving it to
 * playerdata/<uuid>.dat keeps that progress for its owner, on the server and in singleplayer alike.
 */
export async function moveSingleplayerPlayer(worldDir: string): Promise<void> {
  const levelPath = join(worldDir, LEVEL_FILE)
  const level = await readFileIfExists(levelPath)
  const detached = level && detachPlayer(gunzipSync(level))
  if (!detached) return
  await writeFileAtomic(join(worldDir, PLAYER_DATA_FOLDER, `${detached.uuid}.dat`), gzipSync(detached.player))
  await writeFileAtomic(levelPath, gzipSync(detached.level))
}
