import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ExtrasCache } from './extras-cache'

let root = ''
const fetched = vi.fn(async (url: string) => new Response(url.slice('https://x/'.length)))
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'glub-extras-'))
  fetched.mockClear()
  vi.stubGlobal('fetch', fetched)
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await rm(root, { recursive: true, force: true })
})

const extrasOf = (content: string) => ({ sha1: createHash('sha1').update(content).digest('hex'), size: content.length, url: `https://x/${content}` })
const { signal } = new AbortController()

it('downloads each archive once for every game folder of the PC, and never the one this PC sent', async () => {
  const cache = new ExtrasCache(join(root, 'cache'))
  const received = extrasOf('recebido')
  const open = (extras: typeof received) => cache.open(extras, '.zip', async () => extras.url, signal)
  for (let folder = 0; folder < 3; folder++) expect(await readFile(await open(received), 'utf8')).toBe('recebido')
  expect(fetched).toHaveBeenCalledOnce()

  const sent = extrasOf('enviado')
  await writeFile(join(root, 'extras.zip'), 'enviado')
  await cache.keep(join(root, 'extras.zip'), sent.sha1, '.zip')
  expect(await readFile(await open(sent), 'utf8')).toBe('enviado')
  expect(fetched).toHaveBeenCalledOnce()
})

it('gets a damaged one again', async () => {
  const cache = new ExtrasCache(root)
  const open = (content: string) => cache.open(extrasOf(content), '.zip', async () => extrasOf(content).url, signal)
  await writeFile(await open('um'), 'quebrado')
  expect(await readFile(await open('um'), 'utf8')).toBe('um')
})
