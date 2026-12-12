import { describe, expect, it } from 'vitest'
import { parsePlayerProfile, PHOTO_PREFIX } from './player-profiles'

describe('parsePlayerProfile', () => {
  it('lê o nick e a foto', () => {
    const photo = `${PHOTO_PREFIX}AAAA`
    expect(parsePlayerProfile(JSON.stringify({ nick: 'Ana', photo }))).toEqual({ nick: 'Ana', photo })
  })

  it('descarta foto que aponta para fora', () => {
    expect(parsePlayerProfile('{"nick":"Ana","photo":"https://example.com/a.png"}')).toEqual({ nick: 'Ana', photo: undefined })
  })

  it('ignora arquivo quebrado', () => {
    expect(parsePlayerProfile('{')).toBeUndefined()
  })
})
