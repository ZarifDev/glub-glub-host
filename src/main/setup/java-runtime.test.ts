import { mkdirSync, writeFileSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ensureJava } from './java-runtime'

let root: string
const extract = vi.hoisted(() => vi.fn())
vi.mock('node:child_process', () => ({ execFile: extract }))
vi.mock('../app/app-paths', () => ({ getRuntimeDir: () => root }))
vi.mock('./download-file', () => ({ downloadVerified: (_url: string, path: string) => writeFile(path, 'archive') }))

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'java-test-'))
  vi.stubGlobal('fetch', async () => Response.json([{ binary: { package: { link: 'test', checksum: 'test' } } }]))
})

afterEach(async () => {
  extract.mockReset()
  vi.unstubAllGlobals()
  await rm(root, { recursive: true, force: true })
})

it('clears a failed Java extraction without touching earlier files', async () => {
  const other = 'java-21.zip'
  await writeFile(join(root, other), 'other')
  const previous = join(root, 'java-17')
  const pending = join(root, 'java-17.extracting')
  await mkdir(previous)
  await mkdir(pending)
  await writeFile(join(previous, 'existing'), 'previous')
  await writeFile(join(pending, 'existing'), 'pending')
  extract.mockImplementationOnce((_exe, _args, _options, done) => done(new Error('broken archive')))
  await expect(ensureJava(17, vi.fn(), new AbortController().signal)).rejects.toThrow('broken archive')
  expect(await readFile(join(previous, 'existing'), 'utf8')).toBe('previous')
  expect(await readFile(join(pending, 'existing'), 'utf8')).toBe('pending')
  expect((await readdir(root)).sort()).toEqual(['java-17', 'java-17.extracting', other])
})

function putRuntime(folder: string, version: string): void {
  const bin = join(folder, 'jre', 'bin')
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(bin, 'java.exe'), version)
}

it.each(['replace', 'cancel', 'concurrent'])('protects Java during %s', async scenario => {
  const destination = join(root, 'java-17')
  const controller = new AbortController()
  if (scenario !== 'concurrent') {
    await mkdir(destination)
    await writeFile(join(destination, 'previous'), 'keep')
  }
  extract.mockImplementationOnce((_exe, args, _options, done) => {
    putRuntime(args.at(-1), 'new')
    if (scenario === 'concurrent') putRuntime(destination, 'other')
    if (scenario === 'cancel') controller.abort()
    done(null)
  })
  extract.mockImplementation((_exe, _args, _options, done) => done(null))
  const installing = ensureJava(17, vi.fn(), controller.signal)
  if (scenario === 'cancel') {
    await expect(installing).rejects.toMatchObject({ name: 'AbortError' })
    expect(await readdir(destination)).toEqual(['previous'])
  } else {
    expect(await readFile(await installing, 'utf8')).toBe(scenario === 'concurrent' ? 'other' : 'new')
  }
  if (scenario === 'replace') expect(await readdir(destination + '.removing')).toEqual(['previous'])
  expect((await readdir(root)).filter(name => name.startsWith('glub-glub-java-'))).toEqual([])
})
