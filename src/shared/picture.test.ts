import { describe, expect, it } from 'vitest'
import { EMPTY_PROFILE } from './initial-states'
import { pictureOf } from './picture'

describe('pictureOf', () => {
  it('guarda a imagem escolhida mas só a mostra quando ela é a fonte', () => {
    expect(pictureOf({ ...EMPTY_PROFILE, photo: 'foto' }).photo).toBe('foto')
    expect(pictureOf({ ...EMPTY_PROFILE, photo: 'foto', photoSource: 'github' })).toEqual({ isGitHubPhoto: true })
    expect(pictureOf({ ...EMPTY_PROFILE, photo: 'foto', photoSource: 'skin' })).toEqual({})
  })
})
