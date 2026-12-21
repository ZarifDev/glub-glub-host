import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createOpenGamesLookup, gameModsFolders, isLoadedOutdated, openGamesIn } from './running-games'

describe('gameModsFolders', () => {
  it('points at the mods folder of each open game', () => {
    expect(gameModsFolders(openGamesIn('100|C:\\jogos\\meu pack\r\n200|\r\n\r\n'))).toEqual([join('C:\\jogos\\meu pack', 'mods')])
  })
})

describe('createOpenGamesLookup', () => {
  afterEach(() => vi.useRealTimers())

  it('does not ask Windows over and over while a game is open, and notices at once when it closes', async () => {
    vi.useFakeTimers()
    let isGameOpen = true
    const query = vi.fn(async () => (isGameOpen ? '100|C:\\jogo|42|javaw.exe' : ''))
    const lookup = createOpenGamesLookup(query, () => isGameOpen)

    await Promise.all([lookup(), lookup(), lookup()])
    for (let second = 0; second < 50; second++) {
      vi.advanceTimersByTime(1_000)
      expect(await lookup()).toHaveLength(1)
    }
    expect(query).toHaveBeenCalledTimes(1)

    isGameOpen = false
    expect(await lookup()).toEqual([])
    expect(query).toHaveBeenCalledTimes(2)
  })

  it('soon sees a game opened when there was none, and asks again after a failure', async () => {
    vi.useFakeTimers()
    const query = vi.fn(async () => '')
    const lookup = createOpenGamesLookup(query, () => true)
    query.mockRejectedValueOnce(new Error('falhou'))
    await expect(lookup()).rejects.toThrow('falhou')
    expect(await lookup()).toEqual([])
    query.mockResolvedValue('100|C:\\jogo|42|javaw.exe')
    vi.advanceTimersByTime(5_000)
    expect(await lookup()).toHaveLength(1)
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
