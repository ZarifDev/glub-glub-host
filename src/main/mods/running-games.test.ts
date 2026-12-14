import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { gameModsFolders, isLoadedOutdated } from './running-games'

describe('gameModsFolders', () => {
  it('points at the mods folder of each open game', () => {
    expect(gameModsFolders('100|C:\\jogos\\meu pack\r\n200|\r\n\r\n')).toEqual([join('C:\\jogos\\meu pack', 'mods')])
  })
})

describe('isLoadedOutdated', () => {
  it('tells a game that started before a jar arrived, Prism included', async () => {
    const root = await mkdtemp(join(tmpdir(), 'games-'))
    const [game, prism] = [join(root, 'prism', 'instance'), join(root, 'prism')]
    await mkdir(join(game, 'mods'), { recursive: true })
    await writeFile(join(game, 'mods', 'a.jar'), 'a')
    const later = Date.now() + 60_000
    expect(await isLoadedOutdated(game, prism, [{ dir: game, startedAt: 0 }])).toBe(true)
    expect(await isLoadedOutdated(game, prism, [{ startedAt: 0 }])).toBe(true)
    expect(await isLoadedOutdated(game, prism, [{ dir: game, startedAt: later }])).toBe(false)
    expect(await isLoadedOutdated(game, prism, [{ dir: root, startedAt: 0 }])).toBe(false)
    await rm(root, { recursive: true })
  })
})
