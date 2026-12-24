import { expect, it, vi } from 'vitest'
import type { GroupMember } from '../../../shared/contract'
import { ownAccounts, sortPlayers } from './use-known-players'

vi.mock('../app/glub-glub-host', () => ({ hostApi: {} }))

const member = (login: string, playerName?: string): GroupMember => ({ login, playerName, isOwner: false, isOperator: false, commandAccess: 'hosting', isOnline: false })
const github = { kind: 'github' as const, members: [member('ana', 'Ana'), member('zeca', 'Zeca'), member('Bia')] }
const github2 = { kind: 'github' as const, members: [member('bia', 'Bia123')] }
const drive = { kind: 'google-drive' as const, members: [member('ana@x.com', 'Ana'), member('zeca@x.com', 'Zeca')] }
const self = ownAccounts(['ana', 'ana@x.com', undefined], 'Ana')
const logins = (players: { login: string }[]) => players.map(({ login }) => login)

it('lists each person once, with the nick when some server knows it, and never the person inviting', () => {
  const { reachable, elsewhere } = sortPlayers([github, github2], 'github', self)
  expect(reachable.map(({ login, playerName }) => [login, playerName])).toEqual([['bia', 'Bia123'], ['zeca', 'Zeca']])
  expect(elsewhere).toEqual([])
})

it('still shows who is only known in the other place, unless they are known in both', () => {
  const { reachable, elsewhere } = sortPlayers([github, github2, drive], 'google-drive', self)
  expect(logins(reachable)).toEqual(['zeca@x.com'])
  expect(logins(elsewhere)).toEqual(['bia'])
})

it('drops someone added under another account', () => {
  const added = { login: 'bia@x.com', playerName: 'Bia123' }
  expect(sortPlayers([github2], 'google-drive', [...self, added]).elsewhere).toEqual([])
})
