import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { PHOTO_PREFIX, type PlayerProfile } from '../group/player-profiles'
import { readFileIfExists, writeFileAtomic } from '../storage/stored-file'

// Where the OfflineSkins mod looks before asking anyone else.
const SKIN_FOLDER = join('cachedImages', 'skins')
// The nick names the file and was written by another member's app.
const SAFE_NICK = /^[A-Za-z0-9_]{1,16}$/

/** Puts every member's skin in the game folder: the mod only shows what is on the player's own PC. */
export async function writeMemberSkins(gameDir: string, members: PlayerProfile[]): Promise<void> {
  const folder = join(gameDir, SKIN_FOLDER)
  for (const { nick, skin } of members) {
    if (!skin || !SAFE_NICK.test(nick)) continue
    const content = Buffer.from(skin.slice(PHOTO_PREFIX.length), 'base64')
    const path = join(folder, `${nick}.png`)
    if ((await readFileIfExists(path))?.equals(content)) continue
    await mkdir(folder, { recursive: true })
    await writeFileAtomic(path, content)
  }
}
