import { mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { sharePlaces } from './shared-places'

let game: string
beforeEach(async () => (game = await mkdtemp(join(tmpdir(), 'glub-places-'))))
afterEach(() => rm(game, { recursive: true, force: true }))

const put = async (path: string, text: string, date = new Date()) => {
  await mkdir(dirname(join(game, path)), { recursive: true })
  await writeFile(join(game, path), text)
  await utimes(join(game, path), date, date)
}
const read = (path: string) => readFile(join(game, path), 'utf8')
const run = (shouldPause = async () => false) => sharePlaces([game], { worlds: ['Meus-Amigos'], serverName: 'Meus-Amigos (Glub Glub)' }, shouldPause)

const lan = join('mapa', 'dados', 'sozinho', 'Meus-Amigos', 'pontos')
const server = join('mapa', 'dados', 'servidor', 'Meus~Amigos~~Glub~Glub~', 'pontos')

it('keeps a file for each mark the same in both places, removals included', async () => {
  await put(join(lan, 'cache da casa.json'), 'casa')
  await put(join(server, 'mina.json'), 'mina')
  await run()
  expect(await readdir(join(game, lan))).toEqual(['cache da casa.json', 'mina.json'])
  expect(await readdir(join(game, server))).toEqual(['cache da casa.json', 'mina.json'])
  await rm(join(game, lan, 'mina.json'))
  await put(join(lan, 'cache da casa.json'), 'casa nova')
  await run()
  await run()
  expect(await readdir(join(game, server))).toEqual(['cache da casa.json'])
  expect(await read(join(server, 'cache da casa.json'))).toBe('casa nova')
})

it('keeps a single file the same, following the side changed last and not the date', async () => {
  const [alone, online] = [join('outro', 'Meus-Amigos.points'), join('outro', 'localhost.points')]
  await put(alone, 'casa\nmina\nvila', new Date('2026-01-01'))
  await put(online, 'casa')
  await run()
  expect(await read(online)).toBe('casa\nmina\nvila')
  await put(online, 'casa', new Date('2025-01-01'))
  await run()
  expect(await read(alone)).toBe('casa')
})

it('follows what is new when the server has more than one place', async () => {
  const places = ['Meus-Amigos', 'localhost', 'localhost_25566'].map((name) => join('outro', name, 'pontos.txt'))
  for (const place of places) await put(place, 'casa')
  await run()
  await put(places[0], 'casa, mina')
  await run()
  for (const place of places) expect(await read(place)).toBe('casa, mina')
})

it('gives back what vanished in a way the player would not do, and never spreads an empty file', async () => {
  const names = ['a', 'b', 'c', 'd', 'e', 'f'].map((name) => `${name}.json`)
  for (const name of names) await put(join(lan, name), name)
  await put(join(server, 'a.json'), 'a.json')
  await run()
  for (const name of names.slice(1)) await rm(join(game, server, name))
  await put(join(server, 'a.json'), '')
  await run()
  expect(await readdir(join(game, server))).toEqual(names)
  expect(await read(join(server, 'a.json'))).toBe('a.json')
})

it('leaves apart what is of another mod, another kind or another world', async () => {
  const files = [
    join('config', 'mod-a', 'Meus-Amigos', 'x.txt'), join('config', 'mod-b', 'localhost', 'y.txt'),
    join('mod-c', 'cores', 'Meus-Amigos', 'x.txt'), join('mod-c', 'pontos', 'Meus-Amigos', 'x.txt'), join('mod-c', 'servidor', 'localhost', 'y.txt'),
    join('mod-d', 'Outro-Mundo', 'x.txt'), join('mod-d', 'localhost', 'y.txt'),
    join('mod-e', 'Meus-Amigos', 'cache_1', 'parte.png'), join('mod-e', 'localhost', 'y.txt')
  ]
  for (const file of files) await put(file, file)
  await run()
  const all = (await readdir(game, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile() && !entry.name.startsWith('glub-glub'))
  expect(all.length).toBe(files.length + 1)
  await expect(read(join('mod-e', 'localhost', 'cache_1', 'parte.png'))).rejects.toThrow()
})

it('finds a mod that sorts its places inside the config folder', async () => {
  const [alone, online] = [join('config', 'mod', 'lugares', 'local', 'Meus-Amigos'), join('config', 'mod', 'lugares', 'servidor', 'Meus-Amigos (Glub Glub) (localhost)')]
  await put(join(alone, 'itens.json'), 'itens')
  await put(join(online, 'outros.json'), 'outros')
  await run()
  expect(await read(join(online, 'itens.json'))).toBe('itens')
})

it('brings the drawn map too, and goes on from where a game stopped it', async () => {
  const tiles = ['0_0.png', '0_1.png', '1_0.png']
  for (const tile of tiles) await put(join('mapa', 'Meus-Amigos', tile), 'x'.repeat(2 * 1024 * 1024) + tile)
  await put(join('mapa', 'localhost', '0_0.png'), 'pouco')
  let asked = 0
  expect(await run(async () => ++asked > 2)).toBe(false)
  expect(await readdir(join(game, 'mapa', 'localhost'))).toHaveLength(2)
  expect(await run()).toBe(true)
  for (const tile of tiles) expect((await read(join('mapa', 'localhost', tile))).endsWith(tile)).toBe(true)
  await put(join('mapa', 'localhost', '0_0.png'), 'mais explorado')
  await run()
  expect(await read(join('mapa', 'Meus-Amigos', '0_0.png'))).toBe('mais explorado')
})

it('never writes over what the other side lacks, and leaves no copy behind', async () => {
  const [alone, online] = [join('outro', 'Meus-Amigos.points'), join('outro', 'localhost.points')]
  await put(alone, 'casa\nmina')
  await put(online, 'casa\nponte')
  await run()
  expect([await read(alone), await read(online)]).toEqual(['casa\nmina', 'casa\nponte'])
  // Put together by the player on one side, it goes to the other.
  await put(online, 'casa\nponte\nmina')
  await run()
  expect(await read(alone)).toBe('casa\nponte\nmina')
  // Marked on both since then.
  await put(alone, 'casa\nponte\nmina\nfarol')
  await put(online, 'casa\nponte\nmina\nporto')
  await run()
  expect(await read(alone)).toContain('farol')
  expect(await read(online)).toContain('porto')
  expect((await readdir(game)).sort()).toEqual(['glub-glub-places.json', 'outro'])
})
