import type { Picture } from '../../shared/contract'
import type { GitHubClient } from '../github/client'
import { createBranch, readBranchHead } from '../github/git-data'
import { readRepoFile, writeRepoFile } from '../github/repo-file'
import { LOCK_BRANCH, PLAYERS_BRANCH, PLAYERS_FOLDER } from './repo-layout'

const MAX_NICK_LENGTH = 16
const MAX_PREVIOUS_NICKS = 5
const MAX_PHOTO_LENGTH = 64_000
export const PHOTO_PREFIX = 'data:image/png;base64,'

export interface PlayerProfile extends Picture {
  nick: string
  /** Newest first, so a host can move what was played under them. */
  previousNicks?: string[]
  /** The game skin, as a data URL, so the other players see it. */
  skin?: string
}

const isNick = (value: unknown): value is string => typeof value === 'string' && value !== '' && value.length <= MAX_NICK_LENGTH

// Its own branch: writes here can never collide with the world or with the host lock.
const locationOf = (login: string) => ({ path: `${PLAYERS_FOLDER}/${login.toLowerCase()}.json`, branch: PLAYERS_BRANCH })

/** The file was written by another member's app, so only what the screen can safely show gets through. */
export function parsePlayerProfile(content: string): PlayerProfile | undefined {
  try {
    const { nick, photo, isGitHubPhoto, previousNicks, skin } = JSON.parse(content) as Record<string, unknown>
    if (!isNick(nick)) return undefined
    const previous = Array.isArray(previousNicks) ? previousNicks.filter(isNick).slice(0, MAX_PREVIOUS_NICKS) : []
    const isImage = (value: unknown): value is string => typeof value === 'string' && value.startsWith(PHOTO_PREFIX) && value.length <= MAX_PHOTO_LENGTH
    return { nick, photo: isImage(photo) ? photo : undefined, skin: isImage(skin) ? skin : undefined, isGitHubPhoto: isGitHubPhoto === true || undefined, previousNicks: previous.length > 0 ? previous : undefined }
  } catch (error) {
    console.warn('Perfil de jogador ilegível', error)
    return undefined
  }
}

export async function readPlayerProfile(client: GitHubClient, login: string): Promise<PlayerProfile | undefined> {
  const file = await readRepoFile(client, locationOf(login))
  return file && parsePlayerProfile(file.content.toString('utf8'))
}

/** Starts from the lock branch, which every group has and which holds no world files. */
async function ensurePlayersBranch(client: GitHubClient, signal: AbortSignal): Promise<void> {
  if (await readBranchHead(client, PLAYERS_BRANCH, signal)) return
  const start = await readBranchHead(client, LOCK_BRANCH, signal)
  if (start) await createBranch(client, PLAYERS_BRANCH, start, signal)
}

export async function publishPlayerProfile(client: GitHubClient, login: string, profile: PlayerProfile): Promise<void> {
  // Publishing happens in the background and has no cancel button.
  await ensurePlayersBranch(client, new AbortController().signal)
  const location = locationOf(login)
  const current = await readRepoFile(client, location)
  const saved = current && parsePlayerProfile(current.content.toString('utf8'))
  const past = saved ? [saved.nick, ...(saved.previousNicks ?? [])] : []
  const previousNicks = [...new Set(past)].filter((nick) => nick !== profile.nick).slice(0, MAX_PREVIOUS_NICKS)
  const content = Buffer.from(JSON.stringify({ ...profile, previousNicks: previousNicks.length > 0 ? previousNicks : undefined }))
  if (current?.content.equals(content)) return
  await writeRepoFile(client, { ...location, content, sha: current?.sha, message: `Perfil: ${profile.nick}` })
}
