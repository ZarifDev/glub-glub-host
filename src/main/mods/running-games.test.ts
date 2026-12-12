import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { gameModsFolders } from './running-games'

describe('gameModsFolders', () => {
  it('points at the mods folder of each open game', () => {
    expect(gameModsFolders('C:\\jogos\\meu pack\r\n\r\n')).toEqual([join('C:\\jogos\\meu pack', 'mods')])
  })
})
