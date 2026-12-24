import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SECTOR_BYTES } from '../git-pack/sector-delta'
import { BranchMovedError } from '../group-storage/group-storage'
import { WorldSync } from '../sync/world-sync'
import { GitHubStorage } from './github-storage'
import { LocalGit } from './local-git.test-support'
import { PATCH_BRANCH } from './patch-branch'

const REGION_BYTES = 512 * SECTOR_BYTES
const REGION = 'region/r.0.0.mca'
// The real git runs many times in each test, and the machine that publishes the app may be slow.
const GIT_TEST_TIMEOUT_MS = 60_000
const signal = new AbortController().signal
let root: string
let server: LocalGit

vi.setConfig({ testTimeout: GIT_TEST_TIMEOUT_MS, hookTimeout: GIT_TEST_TIMEOUT_MS })

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'envio-git-'))
  server = new LocalGit(join(root, 'github.git'))
  vi.stubGlobal('fetch', server.fetch)
})

afterEach(async () => {
  vi.unstubAllGlobals()
  await rm(root, { recursive: true, force: true })
})

class Pc {
  readonly world: string
  readonly sync: WorldSync

  constructor(readonly name: string) {
    this.world = join(root, name, 'saves', 'mundo')
    this.sync = new WorldSync({
      storage: new GitHubStorage({ owner: 'amigos', name: 'mundo' }, { token: 't', onUnauthorized: () => undefined }),
      serverDir: join(root, name, 'servidor'),
      playerName: name,
      listener: { onProgress: () => undefined, onRateLimitWait: () => undefined },
      resolveWorldDir: async () => this.world,
      readBackupLimit: async () => 1
    })
  }

  async write(path: string, content: Buffer | string): Promise<void> {
    await mkdir(dirname(join(this.world, path)), { recursive: true })
    await writeFile(join(this.world, path), content)
  }

  read = (path: string): Promise<Buffer> => readFile(join(this.world, path))

  /** The game rewrites a chunk in place. */
  async changeChunk(sector: number): Promise<void> {
    const region = await this.read(REGION)
    randomBytes(SECTOR_BYTES).copy(region, sector * SECTOR_BYTES)
    await this.write(REGION, region)
  }

  async send(): Promise<void> {
    await this.sync.markServerStarted()
    await this.sync.pushFinal(signal)
  }

  async receive(): Promise<number> {
    server.calls.length = 0
    await this.sync.pull(signal)
    return server.calls.reduce((sum, { receivedBytes }) => sum + receivedBytes, 0)
  }
}

async function newWorld(name: string): Promise<Pc> {
  const pc = new Pc(name)
  await pc.write('level.dat', 'nivel')
  await pc.write('playerdata/ana.dat', 'ana')
  await pc.write(REGION, randomBytes(REGION_BYTES))
  await pc.send()
  return pc
}

const sentBytes = (): number => server.calls.reduce((sum, call) => sum + call.sentBytes, 0)

it('sends equal files, folders and changes in one request', async () => {
  const ana = new Pc('ana')
  await ana.write('level.dat', 'nivel')
  const region = randomBytes(REGION_BYTES)
  const copies = ['r.0.0.mca', 'r.0.1.mca']
  for (const name of copies) {
    await ana.write(`region/${name}`, region)
    await ana.write(`nether/region/${name}`, region)
    await ana.write(`poi/${name}`, '')
  }
  await ana.send()
  randomBytes(SECTOR_BYTES).copy(region, SECTOR_BYTES)
  for (const name of copies) await ana.write(`region/${name}`, region)
  await ana.send()
  expect(server.calls.filter(({ method }) => method !== 'GET').map(({ host }) => host)).toEqual(['github.com', 'github.com'])
  const bruno = new Pc('bruno')
  await bruno.receive()
  for (const name of copies) expect((await bruno.read(`region/${name}`)).equals(region)).toBe(true)
  expect(await bruno.read('poi/r.0.1.mca')).toHaveLength(0)
})

it('sends a world in one request, whole and valid for git', async () => {
  const ana = await newWorld('ana')
  expect(server.calls.filter(({ method }) => method !== 'GET').map(({ host }) => host)).toEqual(['github.com'])
  expect(server.git('fsck', '--full', '--strict', '--no-dangling')).toBe('')
  expect(server.git('log', '--format=%an|%s', 'main')).toBe('ana|Mundo salvo por ana')
  const bia = new Pc('bia')
  await bia.receive()
  expect((await bia.read(REGION)).equals(await ana.read(REGION))).toBe(true)
  expect(String(await bia.read('playerdata/ana.dat'))).toBe('ana')
})

it('then sends and downloads only the chunks that changed, even some sessions behind', { timeout: 20_000 }, async () => {
  const ana = await newWorld('ana')
  const bia = new Pc('bia')
  await bia.receive()
  for (const sector of [7, 300, 301]) {
    server.calls.length = 0
    await ana.changeChunk(sector)
    await ana.send()
    expect(sentBytes()).toBeLessThan(3 * SECTOR_BYTES)
  }
  expect(await bia.receive()).toBeLessThan(8 * SECTOR_BYTES)
  expect((await bia.read(REGION)).equals(await ana.read(REGION))).toBe(true)
  // Whoever only downloaded also knows what to send.
  server.calls.length = 0
  await bia.changeChunk(20)
  await bia.send()
  expect(sentBytes()).toBeLessThan(3 * SECTOR_BYTES)
  await ana.receive()
  expect((await ana.read(REGION)).equals(await bia.read(REGION))).toBe(true)
  expect(server.git('fsck', '--full', '--strict', '--no-dangling')).toBe('')
})

it('never sends over a world someone else sent meanwhile', { timeout: 20_000 }, async () => {
  const ana = await newWorld('ana')
  const bia = new Pc('bia')
  await bia.receive()
  await ana.changeChunk(3)
  await ana.send()
  const head = server.git('rev-parse', 'main')
  await bia.changeChunk(4)
  await expect(bia.send()).rejects.toBeInstanceOf(BranchMovedError)
  expect(server.git('rev-parse', 'main')).toBe(head)
})

it('goes through once when the connection drops, before or after GitHub has it', { timeout: 20_000 }, async () => {
  const ana = await newWorld('ana')
  for (const [cut, pushes] of [['request', 2], ['answer', 1]] as const) {
    server.calls.length = 0
    server.nextCut = cut
    await ana.changeChunk(pushes)
    await ana.send()
    expect(server.calls.filter(({ host }) => host === 'github.com')).toHaveLength(pushes)
    expect(server.calls.filter(({ host, method }) => host === 'api.github.com' && method !== 'GET')).toEqual([])
    expect(await ana.sync.hasUnsentChanges()).toBe(false)
  }
  const bia = new Pc('bia')
  await bia.receive()
  expect((await bia.read(REGION)).equals(await ana.read(REGION))).toBe(true)
})

it('downloads the whole file when a patch is damaged or missing', { timeout: 20_000 }, async () => {
  const ana = await newWorld('ana')
  const bia = new Pc('bia')
  const caio = new Pc('caio')
  await bia.receive()
  await caio.receive()
  await ana.changeChunk(9)
  await ana.send()
  const [name] = server.git('ls-tree', '--name-only', PATCH_BRANCH).split('\n')
  const wrong = server.git('hash-object', '-w', '-t', 'blob', join(ana.world, 'level.dat'))
  const tree = execFileSync('git', ['-C', join(root, 'github.git'), 'mktree'], { input: `100644 blob ${wrong}\t${name}\n`, encoding: 'utf8' }).trim()
  server.git('update-ref', `refs/heads/${PATCH_BRANCH}`, server.git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit-tree', tree, '-m', 'x'))
  await bia.receive()
  expect((await bia.read(REGION)).equals(await ana.read(REGION))).toBe(true)
  server.git('update-ref', '-d', `refs/heads/${PATCH_BRANCH}`)
  await caio.receive()
  expect((await caio.read(REGION)).equals(await ana.read(REGION))).toBe(true)
})
