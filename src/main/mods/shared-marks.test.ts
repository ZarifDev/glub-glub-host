import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { shareMarks } from './shared-marks'

let game: string
beforeEach(async () => (game = await mkdtemp(join(tmpdir(), 'glub-marks-'))))
afterEach(() => rm(game, { recursive: true, force: true }))

const put = async (path: string, text: string) => {
  await mkdir(dirname(join(game, path)), { recursive: true })
  await writeFile(join(game, path), text)
}
const marks = async (path: string) => (await readFile(join(game, path), 'utf8')).split('\n').filter((line) => line.startsWith('waypoint:')).map((line) => line.split(':')[1])
const point = (name: string) => `waypoint:${name}:A:1:2:3:0:false:0:gui.xaero_default:false:0:0:false`
const run = () => shareMarks([game], ['Amigos'], 'Amigos (Glub Glub)')

const server = join('xaero', 'minimap', 'Multiplayer_localhost', 'dim%0', 'mw$5_1.txt')
const older = join('xaero', 'minimap', 'Multiplayer_localhost', 'dim%0', 'mw$-9_1.txt')
const lan = join('xaero', 'minimap', 'Amigos', 'dim%0', 'waypoints.txt')

it('keeps the server and the LAN waypoints the same, additions and removals', async () => {
  await put(server, `#\n${point('casa')}\n${point('mina')}\n`)
  await put(older, `${point('antigo')}\n`)
  await run()
  expect((await marks(lan)).sort()).toEqual(['antigo', 'casa', 'mina'])
  expect(await marks(server)).toEqual(['casa', 'mina'])

  // Played in LAN: one added, one removed.
  await put(lan, `${point('casa')}\n${point('antigo')}\n${point('vila')}\n`)
  await run()
  expect(await marks(server)).toEqual(['casa', 'vila'])
  expect((await marks(lan)).sort()).toEqual(['antigo', 'casa', 'vila'])

  // Removed as server: gone from LAN too, and it does not come back.
  await put(server, `${point('vila')}\n`)
  await run()
  await run()
  expect((await marks(lan)).sort()).toEqual(['antigo', 'vila'])
})

it('takes nothing away when a file is missing', async () => {
  await put(server, `${point('casa')}\n`)
  await run()
  await rm(join(game, lan))
  await run()
  expect(await marks(server)).toEqual(['casa'])
  expect(await marks(lan)).toEqual(['casa'])
})

it('does not take a file replaced or cut short for waypoints removed by the player', async () => {
  const many = ['a', 'b', 'c', 'd', 'e', 'f']
  await put(server, many.map(point).join('\n'))
  await run()
  await put(lan, `${point('a')}\n`)
  await run()
  expect((await marks(lan)).sort()).toEqual(many)
  await put(server, '')
  await run()
  expect((await marks(server)).sort()).toEqual(many)
})

it('takes many waypoints disabled at once as edits, not as new ones', async () => {
  const many = ['a', 'b', 'c', 'd', 'e']
  await put(server, many.map(point).join('\n'))
  await run()
  await put(lan, many.map((name) => point(name).replace(':false:0:gui', ':true:0:gui')).join('\n'))
  await run()
  const saved = await readFile(join(game, server), 'utf8')
  expect(await marks(server)).toEqual(many)
  expect(saved.match(/:true:0:gui/g)).toHaveLength(many.length)
})

it('finds the folder Xaero gives a world with an underscore', async () => {
  await put(server, `${point('casa')}\n`)
  await shareMarks([game], ['meu_mundo'], 'x')
  expect(await marks(join('xaero', 'minimap', 'meu%us%mundo', 'dim%0', 'waypoints.txt'))).toEqual(['casa'])
})

it('shares JEI bookmarks between the two', async () => {
  const jei = join('config', 'jei', 'world')
  await put(join(jei, 'server', 'Amigos (Glub Glub) (localhost)', 'bookmarks.json'), '[\n  {"version":1},\n  {"id":"a"}\n]')
  await put(join(jei, 'local', 'Amigos', 'bookmarks.json'), '[\n  {"version":1},\n  {"id":"b"}\n]')
  await run()
  const saved = JSON.parse(await readFile(join(game, jei, 'local', 'Amigos', 'bookmarks.json'), 'utf8'))
  expect(saved).toEqual([{ version: 1 }, { id: 'b' }, { id: 'a' }])
})
