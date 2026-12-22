import { isIP } from 'node:net'

const STRANGER_MESSAGE = 'Nick fora do servidor. Entre pelo Radmin ou abra o Glub Glub Host com este nick.'
const MODS_NAMED_IN_KICK = 4
const missingModsMessage = (mods: string[]): string => {
  const rest = mods.length - MODS_NAMED_IN_KICK
  const names = mods.slice(0, MODS_NAMED_IN_KICK).join(', ') + (rest > 0 ? ` e mais ${rest}` : '')
  return `Faltam mods: ${names}. Abra o Glub Glub Host, espere baixar e reabra o jogo.`
}

export interface ScreeningDeps {
  hostName: string
  findMissingMods(playerName: string, runDir: string): Promise<string[]>
  /** The game names published by the group's members. */
  readMemberNicks(): Promise<string[]>
  kick(playerName: string, reason: string): void
}

/** The host never comes through the relay, so their nick there is someone else's. */
async function isStranger(playerName: string, { hostName, readMemberNicks }: ScreeningDeps): Promise<boolean> {
  if (playerName === hostName) return true
  try {
    return !(await readMemberNicks()).includes(playerName)
  } catch (error) {
    console.warn('Nicks do servidor não lidos', error)
    return false
  }
}

export async function screenPlayer(playerName: string, address: string, runDir: string, deps: ScreeningDeps): Promise<void> {
  // Only the relay has no IP, and anyone who learns its public address can reach it.
  if (isIP(address) === 0 && (await isStranger(playerName, deps))) return deps.kick(playerName, STRANGER_MESSAGE)
  // Some mods only fail in the middle of the game, so whoever lacks one is sent back at the door.
  try {
    const missing = await deps.findMissingMods(playerName, runDir)
    if (missing.length > 0) deps.kick(playerName, missingModsMessage(missing))
  } catch (error) {
    console.warn('Mods de quem entrou não conferidos', error)
  }
}
