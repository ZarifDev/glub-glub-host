import { expect, it } from 'vitest'
import type { GroupMember } from '../../../../shared/contract'
import { byPresence, describePresence } from './member-presence'

const member = (login: string, change: Partial<GroupMember> = {}): GroupMember => ({ login, isOwner: false, isOperator: false, isOnline: false, commandAccess: 'hosting', ...change })

it('lists who is around first, each part in alphabetical order', () => {
  const members = [member('bia'), member('zed', { isOnline: true }), member('ana'), member('caio')]
  expect(byPresence(members, ['caio']).map(({ login }) => login)).toEqual(['caio', 'zed', 'ana', 'bia'])
})

it('tells being in the game from only having the app open', () => {
  expect(describePresence(member('Ana', { isOnline: true }), ['ana'])).toBe('Em jogo')
  expect(describePresence(member('Ana', { isOnline: true }), [])).toBe('No lobby')
  expect(describePresence(member('Ana'), [])).toBe('Offline')
})
