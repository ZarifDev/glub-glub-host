import { expect, it } from 'vitest'
import { chosenCommandAccess, mayUseCommands, type CommandAccesses } from './command-access'

it.each([
  [undefined, true, true],
  [undefined, false, false],
  ['always', false, true],
  ['hosting', true, true],
  ['hosting', false, false],
  ['never', true, false]
] as const)('%s, hosting %s: %s', (access, isHost, expected) => {
  expect(mayUseCommands(access, isHost)).toBe(expected)
})

it('ignores what is not a known access', () => {
  const accesses = { ana: 'always', bia: 'dono' } as unknown as CommandAccesses
  expect(['Ana', 'bia', 'constructor'].map((login) => chosenCommandAccess(accesses, login))).toEqual(['always', undefined, undefined])
})
