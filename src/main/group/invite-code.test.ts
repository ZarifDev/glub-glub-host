import { describe, expect, it } from 'vitest'
import { decodeInvite, encodeInvite } from './invite-code'

const invite = {
  owner: 'amigos',
  repo: 'mundo',
  radminNetwork: 'rede-mine',
  radminPassword: ''
}

describe('invite code', () => {
  it('round-trips an invite', () => {
    const code = encodeInvite(invite)
    expect(code.startsWith('mcs1.')).toBe(true)
    expect(decodeInvite(`  ${code}\n`)).toEqual(invite)
  })

  it('drops fields outside the invite', () => {
    const code = encodeInvite({ ...invite, token: 'github_pat_abc' } as typeof invite)
    expect(decodeInvite(code)).toEqual(invite)
  })

  it('rejects malformed codes', () => {
    expect(() => decodeInvite('abc')).toThrow('Código de convite inválido')
    expect(() => decodeInvite('mcs1.%%%')).toThrow('Código de convite corrompido')
    expect(() => decodeInvite(encodeInvite({ ...invite, repo: ' ' }))).toThrow('Convite sem repositório')
  })
})
