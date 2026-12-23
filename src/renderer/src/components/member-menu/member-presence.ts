import type { GroupMember } from '../../../../shared/contract'

export const isInGame = ({ login }: GroupMember, loginsInGame: string[]): boolean =>
  loginsInGame.some((inGame) => inGame.toLowerCase() === login.toLowerCase())

export const isPresent = (member: GroupMember, loginsInGame: string[]): boolean => member.isOnline || isInGame(member, loginsInGame)

/** In the game, only with the app open, or away. */
export function describePresence(member: GroupMember, loginsInGame: string[]): string {
  if (isInGame(member, loginsInGame)) return 'Em jogo'
  return member.isOnline ? 'No lobby' : 'Offline'
}

const nameOf = ({ playerName, login }: GroupMember): string => playerName ?? login

/** Who is around first, each part in alphabetical order. */
export const byPresence = (members: GroupMember[], loginsInGame: string[]): GroupMember[] =>
  [...members].sort(
    (one, other) => Number(isPresent(other, loginsInGame)) - Number(isPresent(one, loginsInGame)) || nameOf(one).localeCompare(nameOf(other), 'pt-BR')
  )
