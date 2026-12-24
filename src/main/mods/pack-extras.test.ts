/** The settings of a pack on their way from who sends it to who plays it, between PCs that already have more or less of them. */
import { createHash, randomBytes } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ModPack } from '../../shared/contract'
import { HashCache } from '../sync/hash-cache'
import { ExtrasCache } from './extras-cache'
import { copyModsToServer, installMods } from './install-mods'
import type { PackExtras } from './pack-extras'
import { prepareExtras, sendExtras } from './publish-extras'

const STORE_URL = 'https://grupo.example/'
const access = { repo: { owner: 'ana', name: 'mundo' }, credentials: { token: 'teste', onUnauthorized: () => undefined } }
const { signal } = new AbortController()

let root = ''
let stored = new Map<string, Buffer>()
let downloaded: string[] = []
let piecesBytes = 0
let servesPieces = true
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'glub-pack-extras-'))
  stored = new Map()
  downloaded = []
  piecesBytes = 0
  servesPieces = true
  vi.stubGlobal('fetch', async (source: string | Request) => {
    const { url, headers } = new Request(source)
    const name = url.slice(STORE_URL.length)
    const content = stored.get(name)
    const range = /^bytes=(\d+)-(\d+)$/.exec(headers.get('range') ?? '')
    if (range && content && servesPieces) {
      const piece = content.subarray(Number(range[1]), Number(range[2]) + 1)
      piecesBytes += piece.length
      return new Response(new Uint8Array(piece), { status: 206 })
    }
    downloaded.push(name)
    return content ? new Response(new Uint8Array(content)) : new Response(null, { status: 404 })
  })
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await rm(root, { recursive: true, force: true })
})

const BIG = randomBytes(400_000)
const FILES: Record<string, string | Buffer> = { 'config/a.toml': 'a = 1', 'config/mod/b.json': '{}', 'kubejs/script.js': 'um', 'defaultconfigs/c.toml': 'c', 'resourcepacks/texturas.zip': BIG }

async function write(dir: string, files: Record<string, string | Buffer>): Promise<void> {
  for (const [file, content] of Object.entries(files)) {
    await mkdir(dirname(join(dir, file)), { recursive: true })
    await writeFile(join(dir, file), content)
  }
}

/** Answers with what went up, by the kind of each. */
async function publish(pc: string, current?: ModPack): Promise<{ pack: ModPack; sent: string[] }> {
  const cache = new ExtrasCache(join(root, pc, 'cache'))
  const workDir = await mkdtemp(join(root, 'work-'))
  const prepared = await prepareExtras({ gameDir: join(root, pc, 'pack'), access, current, cache, hashes: new HashCache(), workDir, signal })
  const extras: PackExtras = await sendExtras(prepared, { put: async (name, content) => (stored.set(name, await content()), STORE_URL + name) }, cache, () => undefined)
  return { pack: { loader: 'fabric', loaderVersion: '0.15', files: [], ...extras }, sent: prepared.uploads.map(({ field }) => field).sort() }
}

const install = (pc: string, pack: ModPack, launchers: string[] = [], game = 'game') =>
  installMods(pack, join(root, pc, game), access, () => undefined, signal, async () => undefined, { cache: new ExtrasCache(join(root, pc, 'cache')), gameDirs: launchers })
const read = (pc: string, file: string, game = 'game') => readFile(join(root, pc, game, file), 'utf8')
const nameOf = (url: string | undefined) => url!.slice(STORE_URL.length)

it('sends the whole once, nothing when the game only wrote the same again, and then just what changed', async () => {
  await write(join(root, 'dona', 'pack'), FILES)
  const first = await publish('dona')
  expect(first.sent).toEqual(['extras', 'extrasIndex'])

  const later = new Date(Date.now() + 60_000)
  await utimes(join(root, 'dona', 'pack', 'config/a.toml'), later, later)
  const same = await publish('dona', first.pack)
  expect(same.sent).toEqual([])
  expect(same.pack).toEqual(first.pack)

  await write(join(root, 'dona', 'pack'), { 'config/a.toml': 'a = 2', 'config/novo.toml': 'n' })
  await rm(join(root, 'dona', 'pack', 'defaultconfigs/c.toml'))
  const changed = await publish('dona', first.pack)
  expect(changed.sent).toEqual(['extrasIndex', 'extrasPatch'])
  expect(changed.pack.extras).toEqual(first.pack.extras)
  expect(changed.pack.extrasPatch!.size).toBeLessThan(2_000)

  await install('amigo', first.pack)
  await write(join(root, 'amigo', 'game'), { 'config/mod/b.json': '{"meu":1}' })
  downloaded = []
  await install('amigo', changed.pack)
  expect(downloaded.sort()).toEqual([nameOf(changed.pack.extrasIndex!.url), nameOf(changed.pack.extrasPatch!.url)].sort())
  expect(await read('amigo', 'config/a.toml')).toBe('a = 2')
  expect(await read('amigo', 'config/novo.toml')).toBe('n')
  expect(await read('amigo', 'config/mod/b.json')).toBe('{"meu":1}')
  await expect(read('amigo', 'defaultconfigs/c.toml')).rejects.toThrow('ENOENT')

  // Whoever arrives now ends with the same, from the whole and the patch, and a second game folder downloads nothing.
  await install('novata', changed.pack)
  downloaded = []
  await install('novata', changed.pack, [], 'outro-launcher')
  expect(downloaded).toEqual([])
  for (const game of ['game', 'outro-launcher']) {
    expect(await read('novata', 'config/a.toml', game)).toBe('a = 2')
    expect(await readFile(join(root, 'novata', game, 'resourcepacks/texturas.zip'))).toEqual(BIG)
    await expect(read('novata', 'defaultconfigs/c.toml', game)).rejects.toThrow('ENOENT')
  }
})

it('takes what some launcher of the PC already has, only when the content is the same', async () => {
  await write(join(root, 'dona', 'pack'), FILES)
  const { pack } = await publish('dona')
  const launcher = join(root, 'amigo', 'qualquer-launcher')
  await write(launcher, FILES)
  await install('amigo', pack, [join(root, 'amigo', 'vazio'), launcher])
  expect(downloaded).toEqual([nameOf(pack.extrasIndex!.url)])
  expect(await read('amigo', 'kubejs/script.js')).toBe('um')

  // Only one is different there: that one comes alone out of the archive, or with all of it where pieces are not served.
  await write(launcher, { 'kubejs/script.js': 'mexido' })
  downloaded = []
  await install('outro', pack, [launcher])
  expect(await read('outro', 'kubejs/script.js')).toBe('um')
  expect(downloaded).toEqual([nameOf(pack.extrasIndex!.url)])
  expect(piecesBytes).toBeLessThan(80_000)
  servesPieces = false
  await install('teimoso', pack, [launcher])
  expect(await read('teimoso', 'kubejs/script.js')).toBe('um')
  expect(downloaded).toContain(nameOf(pack.extras!.url))
})

it('brings the folder of any mod, to the players and to the server', async () => {
  await write(join(root, 'dona', 'pack'), { ...FILES, 'mod-qualquer/dados/regra.json': 'r', 'saves/mundo/level.dat': 'dela' })
  const { pack } = await publish('dona')
  await install('amigo', pack)
  expect(await read('amigo', 'mod-qualquer/dados/regra.json')).toBe('r')
  await expect(read('amigo', 'saves/mundo/level.dat')).rejects.toThrow('ENOENT')
  await copyModsToServer(pack, join(root, 'amigo', 'game'), join(root, 'amigo', 'servidor'), signal)
  expect(await read('amigo', 'mod-qualquer/dados/regra.json', 'servidor')).toBe('r')
  await expect(read('amigo', 'resourcepacks/texturas.zip', 'servidor')).rejects.toThrow('ENOENT')
})

it('makes a new whole when most of it changed, and one server of this PC serves the next', async () => {
  await write(join(root, 'dona', 'pack'), FILES)
  const first = await publish('dona')
  await write(join(root, 'dona', 'pack'), { 'config/a.toml': 'a = 3' })
  const otherServer = await publish('dona')
  expect(otherServer.pack.extras!.sha1).toBe(first.pack.extras!.sha1)
  expect(otherServer.sent).toEqual(['extras', 'extrasIndex', 'extrasPatch'])

  await write(join(root, 'dona', 'pack'), { 'resourcepacks/texturas.zip': randomBytes(400_000) })
  const renewed = await publish('dona', first.pack)
  expect(renewed.sent).toEqual(['extras', 'extrasIndex'])
  expect(renewed.pack.extrasPatch).toBeUndefined()
})

it('still works with a pack of an older version, and with a list that got lost on the way', async () => {
  await write(join(root, 'dona', 'pack'), FILES)
  const { pack } = await publish('dona')
  const { extrasIndex: _, ...older } = pack
  await install('amigo', older)
  expect(await read('amigo', 'config/a.toml')).toBe('a = 1')

  stored.delete(nameOf(pack.extrasIndex!.url))
  await install('outro', pack)
  expect(await read('outro', 'config/a.toml')).toBe('a = 1')
  const record = JSON.parse(await read('outro', 'glub-glub-mods.json')) as { extrasIndex?: string }
  expect(record.extrasIndex).toBeUndefined()
  const renewed = await publish('terceira', undefined).catch((error: Error) => error)
  expect(renewed).toMatchObject({ sent: [] })
})

it('repairs after a restart what a power cut left empty, without touching what the player set', async () => {
  await write(join(root, 'dona', 'pack'), FILES)
  const { pack } = await publish('dona')
  await install('amigo', pack)
  const game = join(root, 'amigo', 'game')
  await write(game, { 'config/a.toml': Buffer.alloc(5), 'kubejs/script.js': Buffer.alloc(2), 'config/mod/b.json': '{"meu":1}' })
  await install('amigo', pack)
  expect(await readFile(join(game, 'config/a.toml'))).toEqual(Buffer.alloc(5))

  const recordPath = join(game, 'glub-glub-mods.json')
  const readRecord = async () => JSON.parse(await readFile(recordPath, 'utf8')) as { extrasPlacedAt?: number }
  await writeFile(recordPath, JSON.stringify({ ...(await readRecord()), extrasPlacedAt: 1 }))
  await install('amigo', pack)
  expect(await read('amigo', 'config/a.toml')).toBe('a = 1')
  expect(await read('amigo', 'kubejs/script.js')).toBe('um')
  expect(await read('amigo', 'config/mod/b.json')).toBe('{"meu":1}')

  // Nothing left to repair after another restart, so it is not looked at again.
  await writeFile(recordPath, JSON.stringify({ ...(await readRecord()), extrasPlacedAt: 1 }))
  await install('amigo', pack)
  expect((await readRecord()).extrasPlacedAt).toBeUndefined()
})

it('refuses a list that points outside the folders of a pack', async () => {
  await write(join(root, 'dona', 'pack'), FILES)
  const { pack } = await publish('dona')
  const { gzipSync } = await import('node:zlib')
  const bad = gzipSync(JSON.stringify({ base: pack.extras!.sha1, files: { 'config/../../fora.txt': 'a'.repeat(40) }, changes: {} }))
  const sha1 = createHash('sha1').update(bad).digest('hex')
  stored.set('ruim.json.gz', bad)
  await install('amigo', { ...pack, extrasIndex: { sha1, size: bad.length, url: `${STORE_URL}ruim.json.gz` } })
  expect(await read('amigo', 'config/a.toml')).toBe('a = 1')
})
