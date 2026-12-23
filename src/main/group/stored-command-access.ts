import type { CommandAccess, CommandAccesses } from '../../shared/command-access'
import type { GroupStorage } from '../group-storage/group-storage'
import { rewriteFile } from '../group-storage/rewrite-file'
import { ensurePlayersBranch } from './player-profiles'
import { COMMAND_ACCESS_FILE, PLAYERS_BRANCH } from './repo-layout'

// Away from the world's branch: it changes while a server is open, whose world is sent to that one.
const LOCATION = { path: COMMAND_ACCESS_FILE, branch: PLAYERS_BRANCH }
const COMMIT_MESSAGE = 'Comandos no jogo'

function parseAccesses(content: Buffer): CommandAccesses | undefined {
  try {
    return JSON.parse(content.toString('utf8')) as CommandAccesses
  } catch (error) {
    console.warn('Permissões de comandos ilegíveis', error)
    return undefined
  }
}

export async function readCommandAccess(storage: GroupStorage): Promise<CommandAccesses | undefined> {
  const file = await storage.readFile(LOCATION)
  return file && parseAccesses(file.content)
}

export async function writeCommandAccess(storage: GroupStorage, login: string, access: CommandAccess): Promise<void> {
  // A short write in the background, with no cancel button.
  await ensurePlayersBranch(storage, new AbortController().signal)
  await rewriteFile(storage, {
    location: LOCATION,
    message: COMMIT_MESSAGE,
    compose: (file) => Buffer.from(`${JSON.stringify({ ...(file && parseAccesses(file)), [login.toLowerCase()]: access }, null, 2)}\n`)
  })
}
