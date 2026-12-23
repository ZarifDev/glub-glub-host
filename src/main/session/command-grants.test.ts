import { expect, it, vi } from 'vitest'
import type { CommandAccesses } from '../../shared/command-access'
import { CommandGrants } from './command-grants'

const HOST = { name: 'ana', isHost: true }
const GUEST = { name: 'Bia', isHost: false }

function setUp(readAccesses: () => Promise<CommandAccesses | undefined>) {
  const sent: string[] = []
  const readMembers = vi.fn(async () => [{ login: 'bia-login', nick: 'Bia' }])
  const grants = new CommandGrants({ hostLogin: 'ana', readAccesses, readMembers, sendCommand: (line) => sent.push(line) })
  return { grants, sent, readMembers }
}

it('never lets an older answer undo a newer choice', async () => {
  let answerFirst: (accesses: CommandAccesses) => void = () => undefined
  const readAccesses = vi.fn()
    .mockReturnValueOnce(new Promise<CommandAccesses>((resolve) => (answerFirst = resolve)))
    .mockResolvedValueOnce({ 'bia-login': 'never' })
  const { grants, sent } = setUp(readAccesses)
  const first = grants.refresh([GUEST])
  const second = grants.refresh([GUEST])
  answerFirst({ 'bia-login': 'always' })
  await Promise.all([first, second])
  expect(sent).toEqual(['op Bia', 'deop Bia'])
})

it('lets the host use commands with the group out of reach, and tries again for the next player', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  const { grants, sent } = setUp(vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ 'bia-login': 'always' }))
  await grants.welcome(HOST)
  await grants.welcome(GUEST)
  expect(sent).toEqual(['op ana', 'op Bia'])
})

it('reads the members once for everyone, and not at all while nobody was chosen', async () => {
  const readAccesses = vi.fn().mockResolvedValueOnce(undefined).mockResolvedValue({ 'bia-login': 'always' })
  const { grants, readMembers } = setUp(readAccesses)
  await grants.refresh([GUEST])
  expect(readMembers).not.toHaveBeenCalled()
  await grants.refresh([GUEST, { name: 'Caio', isHost: false }])
  expect(readMembers).toHaveBeenCalledOnce()
})

it('sends nothing again while the choice is the same, and tries again what failed', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  const { grants, sent, readMembers } = setUp(async () => ({ 'bia-login': 'always' }))
  readMembers.mockRejectedValueOnce(new Error('offline'))
  await grants.refresh([GUEST])
  expect(sent).toEqual([])
  await grants.refresh([GUEST])
  await grants.refresh([GUEST])
  expect(sent).toEqual(['op Bia'])
})
