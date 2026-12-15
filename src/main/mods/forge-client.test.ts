import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { forgeClientReady } from './forge-client'
import { installForgeSilently, type LoaderSetup } from './mod-loader'

vi.mock('../app/app-paths', () => ({ getRuntimeDir: () => root }))

let root: string
const id = '1.21.1-forge-52.0.1'
const version = () => join(root, 'versions', id, id + '.json')
const digest = createHash('sha1').update('correct').digest('hex')
const profile = { data: {
  PATCHED: { client: '[net.minecraftforge:forge:1.21.1-52.0.1:client]' },
  PATCHED_SHA: { client: "'" + digest + "'" }
} }

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'jogos do João '))
  await mkdir(dirname(version()), { recursive: true })
  await writeFile(version(), JSON.stringify({ id, mainClass: 'launcher' }))
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await rm(root, { recursive: true, force: true })
})

it.each([true, false])('does not approve an unverified CurseForge install offline (damaged cache: %s)', async damaged => {
  if (damaged) await writeFile(join(root, 'forge-1.21.1-52.0.1-installer.jar'), 'truncated')
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
  const setup: LoaderSetup = {
    minecraftVersion: '1.21.1',
    pack: { loader: 'forge', loaderVersion: '52.0.1', files: [] },
    signal: new AbortController().signal,
    javaExecutable: '',
    onProgress: () => {}
  }
  const findJava = vi.fn()
  await expect(installForgeSilently(setup, root, findJava)).rejects.toThrow('offline')
  expect(findJava).not.toHaveBeenCalled()
})

it('requires the generated client with the checksum declared by this build', async () => {
  const jar = join(root, 'libraries', 'net', 'minecraftforge', 'forge', '1.21.1-52.0.1', 'forge-1.21.1-52.0.1-client.jar')
  expect(await forgeClientReady(root, id, profile)).toBe(false)
  await mkdir(dirname(jar), { recursive: true })
  await writeFile(jar, 'damaged')
  expect(await forgeClientReady(root, id, profile)).toBe(false)
  await writeFile(jar, 'correct')
  expect(await forgeClientReady(root, id, profile)).toBe(true)
})

it('checks the version even for installers without checksums', async () => {
  expect(await forgeClientReady(root, id)).toBe(true)
  await writeFile(version(), '{"id":"other","mainClass":"launcher"}')
  expect(await forgeClientReady(root, id)).toBe(false)
  await writeFile(version(), '{')
  expect(await forgeClientReady(root, id)).toBe(false)
})
