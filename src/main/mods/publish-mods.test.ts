import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { TransferProgress } from '../../shared/contract'
import { ExtrasCache } from './extras-cache'
import { findModSources } from './modrinth'
import { publishMods } from './publish-mods'

const put = vi.hoisted(() => vi.fn())
vi.mock('../group-storage/open-group-storage', () => ({ openGroupStorage: () => ({ openAssetStore: async () => ({ put }) }) }))
vi.mock('./modrinth', () => ({ findModSources: vi.fn() }))
vi.mock('./mod-loader', () => ({ latestLoaderVersion: async () => '47' }))

let root = ''
beforeEach(async () => void (root = await mkdtemp(join(tmpdir(), 'glub-publish-'))))
afterEach(() => rm(root, { recursive: true, force: true }))

const sha1Of = (text: string): string => createHash('sha1').update(text).digest('hex')

it('sends several at once what no site has, each content once, and names the pack as its instance', async () => {
  const contents = { 'a.jar': 'aa', 'b.jar': 'bb', 'copia-de-a.jar': 'aa', 'site.jar': 'site' }
  const gameDir = join(root, 'pasta', 'minecraft')
  await mkdir(join(gameDir, 'mods'), { recursive: true })
  await writeFile(join(root, 'pasta', 'instance.cfg'), 'InstanceType=OneSix\r\nname=Meu Pack\r\n')
  for (const [name, content] of Object.entries(contents)) await writeFile(join(gameDir, 'mods', name), content)
  vi.mocked(findModSources).mockResolvedValue(new Map([[sha1Of('site'), { url: 'https://site/site.jar', isClientOnly: true }]]))
  let sending = 0
  let mostAtOnce = 0
  put.mockImplementation(async (asset: string) => {
    mostAtOnce = Math.max(mostAtOnce, ++sending)
    await new Promise((resolve) => setTimeout(resolve, 5))
    sending--
    return `https://grupo/${asset}`
  })
  const progress: TransferProgress[] = []
  const repo = { owner: 'ana', name: 'casa' }
  const pack = await publishMods({ repo, credentials: { token: '', onUnauthorized: vi.fn() }, folder: gameDir, loader: 'forge', minecraftVersion: '1.20.1', jarHashesPath: join(root, 'hashes.json'), extrasCache: new ExtrasCache(join(root, 'extras')), onProgress: (now) => progress.push(now), signal: new AbortController().signal })
  expect(pack.name).toBe('Meu Pack')
  expect(pack.files.map(({ name, url }) => [name, url])).toEqual([
    ['a.jar', `https://grupo/${sha1Of('aa')}.jar`],
    ['b.jar', `https://grupo/${sha1Of('bb')}.jar`],
    ['copia-de-a.jar', `https://grupo/${sha1Of('aa')}.jar`],
    ['site.jar', 'https://site/site.jar']
  ])
  expect(put).toHaveBeenCalledTimes(2)
  expect(mostAtOnce).toBe(2)
  expect(progress.at(-1)).toEqual({ doneBytes: 4, totalBytes: 4 })
})
