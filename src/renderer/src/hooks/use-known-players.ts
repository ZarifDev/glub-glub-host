import { useEffect, useReducer } from 'react'
import type { Group, GroupMember, StorageKind } from '../../../shared/contract'
import { storageKindOf } from '../../../shared/storage-account'
import { hostApi } from '../app/glub-glub-host'
import { membersKey } from './cache-keys'
import { prefetch, readCached, subscribeCache } from './loaded-cache'

/** Enough to recognise someone and let them in. */
export type Invitee = Pick<GroupMember, 'login' | 'playerName' | 'photo' | 'isGitHubPhoto'>

export interface KnownPlayers {
  /** Their login works where the server is kept. */
  reachable: Invitee[]
  /** Known only by an account of the other place, so the login has to be asked. */
  elsewhere: Invitee[]
}

const nameOf = ({ playerName, login }: Invitee): string => playerName ?? login
const isSameName = (one: Invitee, other: Invitee): boolean => one.playerName !== undefined && one.playerName.toLowerCase() === other.playerName?.toLowerCase()

/** Each person once, whatever number of servers they share with this one. */
function mergePlayers(memberLists: GroupMember[][]): GroupMember[] {
  const byLogin = new Map<string, GroupMember>()
  for (const member of memberLists.flat()) {
    const key = member.login.toLowerCase()
    const known = byLogin.get(key)
    // One list may know the nick and the picture that another does not.
    if (!known || (!known.playerName && member.playerName)) byLogin.set(key, member)
  }
  return [...byLogin.values()].sort((one, other) => nameOf(one).localeCompare(nameOf(other), 'pt-BR'))
}

/** Without whoever is already `present`, this person included. The nick tells when two accounts are the same one. */
export function sortPlayers(lists: { kind: StorageKind; members: GroupMember[] }[], kind: StorageKind, present: Invitee[]): KnownPlayers {
  const membersOf = (isWanted: (listKind: StorageKind) => boolean) => mergePlayers(lists.filter((list) => isWanted(list.kind)).map(({ members }) => members))
  const isPresent = (player: Invitee): boolean => present.some((other) => other.login.toLowerCase() === player.login.toLowerCase() || isSameName(other, player))
  const reachable = membersOf((listKind) => listKind === kind)
  const elsewhere = membersOf((listKind) => listKind !== kind).filter((player) => !reachable.some((known) => isSameName(known, player)))
  return { reachable: reachable.filter((player) => !isPresent(player)), elsewhere: elsewhere.filter((player) => !isPresent(player)) }
}

/** Everyone in the servers of this PC, apart from who is already in the one being filled. */
export function useKnownPlayers(servers: Group[], kind: StorageKind, present: Invitee[]): KnownPlayers {
  const [, showChanges] = useReducer((revision: number) => revision + 1, 0)
  useEffect(() => subscribeCache(showChanges), [])
  useEffect(() => {
    for (const { owner, name } of servers) prefetch(membersKey({ owner, name }), () => hostApi.listMembers({ owner, name }))
  }, [servers])
  return sortPlayers(servers.map((server) => ({ kind: storageKindOf(server), members: readCached<GroupMember[]>(membersKey(server)) ?? [] })), kind, present)
}

/** This person, under each account. */
export const ownAccounts = (logins: (string | undefined)[], playerName: string): Invitee[] =>
  logins.flatMap((login) => (login ? [{ login, playerName: playerName || undefined }] : []))
