import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { gitBlobSha } from '../github/git-blob-sha'
import { SectorMaps } from './sector-maps'

const REGION = 'world/region/r.0.0.mca'
let root: string
let path: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'setores-'))
  path = join(root, 'sector-maps.bin')
})

afterEach(() => rm(root, { recursive: true, force: true }))

async function savedMap(): Promise<string> {
  const content = randomBytes(10_000)
  const sha = gitBlobSha(content)
  const maps = new SectorMaps()
  maps.learn(REGION, sha, content)
  maps.learn('world/level.dat', gitBlobSha(Buffer.from('level')), content)
  await maps.save(path, [sha])
  expect((await SectorMaps.load(path)).get(sha)).toEqual(maps.get(sha))
  return sha
}

it('is the same after a restart, and only for regions', async () => {
  await savedMap()
  expect((await SectorMaps.load(path)).get(gitBlobSha(Buffer.from('level')))).toBeUndefined()
})

it('forgets the regions that are no longer in sync', async () => {
  const sha = await savedMap()
  const maps = await SectorMaps.load(path)
  const next = randomBytes(8192)
  maps.learn(REGION, gitBlobSha(next), next)
  await maps.save(path, [gitBlobSha(next)])
  expect((await SectorMaps.load(path)).get(sha)).toBeUndefined()
})

it('is never trusted when damaged, not even in a single byte', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  const sha = await savedMap()
  const content = await readFile(path)
  content[content.length - 5] ^= 1
  await writeFile(path, content)
  expect((await SectorMaps.load(path)).get(sha)).toBeUndefined()
  await writeFile(path, Buffer.alloc(content.length))
  expect((await SectorMaps.load(path)).get(sha)).toBeUndefined()
})
