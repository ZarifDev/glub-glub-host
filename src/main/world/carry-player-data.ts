import { createHash } from 'node:crypto'
import { rename } from 'node:fs/promises'
import { join } from 'node:path'
import { pathExists } from '../storage/stored-file'

export interface PlayerNicks {
  nick: string
  /** Newest first. */
  previousNicks: string[]
}

const PLAYER_FILES = [
  { folder: 'playerdata', extension: 'dat' },
  { folder: 'stats', extension: 'json' },
  { folder: 'advancements', extension: 'json' }
]

/** The identity an offline-mode server gives a nick. */
export function offlineUuid(nick: string): string {
  const bytes = createHash('md5').update(`OfflinePlayer:${nick}`, 'utf8').digest()
  bytes[6] = (bytes[6] & 0x0f) | 0x30
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  return bytes.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
}

async function carryOne(worldDir: string, { nick, previousNicks }: PlayerNicks, takenNicks: Set<string>): Promise<void> {
  const fileOf = (owner: string, { folder, extension }: (typeof PLAYER_FILES)[number]): string =>
    join(worldDir, folder, `${offlineUuid(owner)}.${extension}`)
  // Someone who already has an inventory under this nick keeps it.
  if (await pathExists(fileOf(nick, PLAYER_FILES[0]))) return
  for (const previous of previousNicks.filter((name) => !takenNicks.has(name))) {
    if (!(await pathExists(fileOf(previous, PLAYER_FILES[0])))) continue
    for (const kind of PLAYER_FILES) {
      if ((await pathExists(fileOf(previous, kind))) && !(await pathExists(fileOf(nick, kind)))) {
        await rename(fileOf(previous, kind), fileOf(nick, kind))
      }
    }
    return
  }
}

/**
 * An offline-mode server knows players by nick alone, so whoever changed nick would start from nothing.
 * Their inventory, statistics and advancements move to the new one. Only run with the server closed.
 */
export async function carryPlayerData(worldDir: string, players: PlayerNicks[]): Promise<void> {
  const takenNicks = new Set(players.map((player) => player.nick))
  for (const player of players) await carryOne(worldDir, player, takenNicks)
}
