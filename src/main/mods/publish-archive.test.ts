import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ExtrasCache } from './extras-cache'
import { zipFolders } from './pack-archive'
import { readPackTarget } from './pack-target'
import { publishPackArchive } from './publish-archive'

const put = vi.hoisted(() => vi.fn(async (name: string) => `https://grupo/${name}`))
vi.mock('../group-storage/open-group-storage', () => ({ openGroupStorage: () => ({ openAssetStore: async () => ({ put }) }) }))
vi.mock('./modrinth', () => ({ findModSources: async () => new Map(), findGameVersion: async () => '1.21.4' }))
vi.mock('./mod-loader', () => ({ latestLoaderVersion: async () => '0.16' }))

let root = ''
beforeEach(async () => void (root = await mkdtemp(join(tmpdir(), 'glub-archive-'))))
afterEach(async () => {
  vi.unstubAllGlobals()
  await rm(root, { recursive: true, force: true })
})

const sha1Of = (text: string): string => createHash('sha1').update(text).digest('hex')
async function pack(name: string, files: Record<string, string>): Promise<string> {
  const content = join(root, 'conteudo')
  for (const [file, text] of Object.entries(files)) {
    await mkdir(dirname(join(content, file)), { recursive: true })
    await writeFile(join(content, file), text)
  }
  const zip = join(root, 'pack.zip')
  await zipFolders(content, [...new Set(Object.keys(files).map((file) => file.split('/')[0]))], zip)
  await rename(zip, join(root, name))
  return join(root, name)
}
const publish = (archive: string, minecraftVersion = '1.21.4') => publishPackArchive(archive, {
  repo: { owner: 'ana', name: 'casa' }, credentials: { token: '', onUnauthorized: vi.fn() }, minecraftVersion, digestCachePath: join(root, 'digests.json'),
  extrasCache: new ExtrasCache(join(root, 'cache')), onProgress: () => undefined, signal: new AbortController().signal
})

it('takes a Modrinth pack: its mods by address, its own jar, and the settings of any folder', async () => {
  vi.stubGlobal('fetch', async () => new Response('textura'))
  const files = [
    { path: 'mods/um.jar', hashes: { sha1: sha1Of('um') }, downloads: ['https://site/um.jar'], fileSize: 2 },
    { path: 'mods/visual.jar', hashes: { sha1: sha1Of('v') }, env: { client: 'required', server: 'unsupported' }, downloads: ['https://site/v.jar'], fileSize: 1 },
    { path: 'resourcepacks/t.zip', hashes: { sha1: sha1Of('textura') }, downloads: ['https://site/t.zip'], fileSize: 7 }
  ]
  const archive = await pack('Meu.mrpack', {
    'modrinth.index.json': JSON.stringify({ name: 'Meu', versionId: '2', dependencies: { minecraft: '1.21.4', 'fabric-loader': '0.16.9' }, files }),
    'overrides/mods/proprio.jar': 'proprio', 'overrides/pasta-de-mod/a.json': '1', 'client-overrides/config/b.toml': 'b'
  })
  expect(await readPackTarget(archive)).toEqual({ minecraftVersion: '1.21.4', loader: 'fabric' })
  const published = await publish(archive)
  expect(published).toMatchObject({ name: 'Meu 2', loader: 'fabric', loaderVersion: '0.16.9' })
  expect(published.files.map(({ name, url, isClientOnly }) => [name, url, isClientOnly])).toEqual([
    ['um.jar', 'https://site/um.jar', false], ['visual.jar', 'https://site/v.jar', true], ['proprio.jar', `https://grupo/${sha1Of('proprio')}.jar`, false]
  ])
  expect(published.extras).toBeDefined()
  await expect(publish(archive, '1.20.1')).rejects.toThrow('1.21.4')
})

it('takes a game folder zipped by hand or by a launcher, at any depth, and says when there is no pack', async () => {
  const archive = await pack('Exportado.zip', {
    'Minha/mmc-pack.json': JSON.stringify({ components: [{ uid: 'net.minecraft', version: '1.21.4' }, { uid: 'net.fabricmc.fabric-loader', version: '0.16.1' }] }),
    'Minha/.minecraft/mods/a.jar': 'a', 'Minha/.minecraft/config/a.toml': 'a'
  })
  const published = await publish(archive)
  expect(published).toMatchObject({ name: 'Exportado', loader: 'fabric', loaderVersion: '0.16.1' })
  expect(published.files.map(({ name }) => name)).toEqual(['a.jar'])
  await rm(join(root, 'conteudo'), { recursive: true })
  await expect(publish(await pack('foto.zip', { 'album/foto.png': 'x' }))).rejects.toThrow('Não achei mods')
})

it('asks the mods which game they were made for when the launcher does not say', async () => {
  const game = join(root, 'launcher-desconhecido')
  await mkdir(join(game, 'mods', 'x'), { recursive: true })
  await writeFile(join(game, 'mods', 'x', 'fabric.mod.json'), '{}')
  await zipFolders(join(game, 'mods', 'x'), ['fabric.mod.json'], join(game, 'mods', 'a.zip'))
  await rename(join(game, 'mods', 'a.zip'), join(game, 'mods', 'a.jar'))
  expect(await readPackTarget(game)).toEqual({ minecraftVersion: '1.21.4', loader: 'fabric' })
})
