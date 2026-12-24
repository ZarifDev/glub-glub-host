import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { pathExists } from '../storage/stored-file'
import { ensureServerLoader, type LoaderSetup } from './mod-loader'

let root: string
const install = vi.hoisted(() => vi.fn())
vi.mock('../app/app-paths', () => ({ getRuntimeDir: () => root }))
const profile = vi.hoisted(() => ({ json: '{}' }))
vi.mock('./zip-entry', async (original) => ({ ...(await original<typeof import('./zip-entry')>()), readZipEntry: async () => profile.json }))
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

it('installs again what was stopped halfway, without the jar cut short', async () => {
  profile.json = JSON.stringify({ data: { PATCHED: { server: `[net.minecraftforge:forge:${build}:server]` } } })
  const libraries = join(root, 'libraries')
  const forge = join(libraries, 'net/minecraftforge/forge', build)
  const cutJar = join(libraries, 'net/minecraft/server/1.20.1/server-1.20.1.jar')
  const wholeZip = Buffer.alloc(22)
  wholeZip.writeUInt32LE(0x06054b50)
  for (const file of [join(forge, 'win_args.txt'), cutJar]) {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, 'cut')
  }
  install.mockReset()
  install.mockImplementation((_java, _args, _options, done) => {
    expect(existsSync(cutJar)).toBe(false)
    writeFileSync(join(forge, `forge-${build}-server.jar`), wholeZip)
    done(null)
  })
  await ensureServerLoader(setup, root, vi.fn())
  await ensureServerLoader(setup, root, vi.fn())
  expect(install).toHaveBeenCalledTimes(1)
})

it('starts the old server of its own build, and not of one whose number begins the same', async () => {
  const wholeZip = Buffer.alloc(22)
  wholeZip.writeUInt32LE(0x06054b50)
  for (const name of ['forge-1.16.5-36.2.39.jar', 'forge-1.16.5-36.2.3.jar']) await writeFile(join(root, name), wholeZip)
  const old: LoaderSetup = { ...setup, minecraftVersion: '1.16.5', pack: { loader: 'forge', loaderVersion: '36.2.3', files: [] } }
  expect(await ensureServerLoader(old, root, vi.fn())).toEqual(['-jar', 'forge-1.16.5-36.2.3.jar'])
})
