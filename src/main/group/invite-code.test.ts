import { describe, expect, it } from 'vitest'
import { decodeInvite, encodeInvite } from './invite-code'
import { isInviteCode } from '../../shared/storage-account'

const group = { owner: 'amigos', name: 'mundo', radminNetwork: 'rede-mine', radminPassword: '' }

describe('invite code', () => {
  it('round-trips a group', () => {
    const code = encodeInvite(group)
    expect(isInviteCode(` ${code}`)).toBe(true)
    expect(isInviteCode('dono/servidor')).toBe(false)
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

describe('invite code of a group named to escape its folder', () => {
  it.each(['..', 'a/../../b', 'a\\b', 'c:'])('refuses %s', (name) => {
    expect(() => decodeInvite(encodeInvite({ ...group, name }))).toThrow('inválido')
    expect(() => decodeInvite(encodeInvite({ ...group, owner: name }))).toThrow('inválido')
  })
})

describe('invite code of a Google Drive group', () => {
  it('carries the folder under a prefix that older versions refuse', () => {
    const driveGroup = { ...group, owner: 'ana@x.com', driveFolderId: 'pasta_1-A' }
    const code = encodeInvite(driveGroup)
    expect(code.startsWith('ggh2.')).toBe(false)
    expect(decodeInvite(code)).toEqual(driveGroup)
    expect(() => decodeInvite(encodeInvite({ ...driveGroup, driveFolderId: '../x' }))).toThrow('inválido')
  })
})
