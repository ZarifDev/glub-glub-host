import { mkdirSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { pathExists } from '../storage/stored-file'
import { ensureServerLoader, type LoaderSetup } from './mod-loader'

let root: string
const install = vi.hoisted(() => vi.fn())
vi.mock('../app/app-paths', () => ({ getRuntimeDir: () => root }))
vi.mock('./zip-entry', () => ({ readZipEntry: async () => '{}' }))
vi.mock('node:child_process', () => ({ execFile: install }))

const build = '1.20.1-47.4.20'
const installer = () => join(root, `forge-${build}-installer.jar`)
const log = () => installer() + '.log'
const setup: LoaderSetup = {
  minecraftVersion: '1.20.1',
  pack: { loader: 'forge', loaderVersion: '47.4.20', files: [] },
  signal: new AbortController().signal,
  javaExecutable: 'mock-java',
  onProgress: vi.fn()
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'forge-test-'))
  await writeFile(installer(), 'cached')
})
afterEach(() => rm(root, { recursive: true, force: true }))

it.each([
  { hadLog: false, isComplete: true },
  { hadLog: true, isComplete: true },
  { hadLog: false, isComplete: false }
])('keeps Forge diagnostics unless a new installation is confirmed %o', async ({ hadLog, isComplete }) => {
  if (hadLog) await writeFile(log(), 'previous')
  install.mockImplementationOnce((_java, _args, _options, done) => {
    writeFileSync(log(), 'diagnostics')
    if (isComplete) {
      const args = join(root, 'libraries/net/minecraftforge/forge', build, 'win_args.txt')
      mkdirSync(dirname(args), { recursive: true })
      writeFileSync(args, 'installed')
    }
    done(null)
  })
  await ensureServerLoader(setup, root, vi.fn())
  expect(await pathExists(log())).toBe(hadLog || !isComplete)
  expect(await pathExists(installer())).toBe(true)
})
