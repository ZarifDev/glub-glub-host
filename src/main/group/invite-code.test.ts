import { describe, expect, it } from 'vitest'
import { decodeInvite, encodeInvite } from './invite-code'

const group = { owner: 'amigos', name: 'mundo', radminNetwork: 'rede-mine', radminPassword: '' }

describe('invite code', () => {
  it('round-trips a group', () => {
    const code = encodeInvite(group)
    expect(code.startsWith('ggh2.')).toBe(true)
    expect(decodeInvite(`  ${code}\n`)).toEqual(group)
  })

  it('hides the group and catches an edited code', () => {
    const code = encodeInvite(group)
    expect(Buffer.from(code.slice('ggh2.'.length), 'base64url').toString('utf8')).not.toContain('rede-mine')
    expect(() => decodeInvite(code.slice(0, -4))).toThrow('Código de convite inválido')
  })

  it('drops fields outside the group', () => {
    const code = encodeInvite({ ...group, token: 'github_pat_abc' } as typeof group)
    expect(decodeInvite(code)).toEqual(group)
  })

  it('rejects malformed codes', () => {
    expect(() => decodeInvite('abc')).toThrow('Código de convite inválido')
    expect(() => decodeInvite('ggh2.%%%')).toThrow('Código de convite inválido')
    expect(() => decodeInvite(encodeInvite({ ...group, name: ' ' }))).toThrow('Convite sem repositório')
  })
})
