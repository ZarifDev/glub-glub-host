import { createHash } from 'node:crypto'
import { link, mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModFile, ModPack } from '../../shared/contract'
import { assertSafePack, copyModsToServer, installMods, requestFor } from './install-mods'
import { ExtrasCache } from './extras-cache'
import { createLocalModFinder, type FindLocalMod } from './local-mod-finder'
import { zipFolders } from './pack-archive'

const OWN_ASSET = 'https://api.github.com/repos/Ana/mundo/releases/assets/1'
const PUBLIC_MOD = 'https://cdn.modrinth.com/sodium.jar'

const mod = (name: string, url: string, isClientOnly = false): ModFile => ({
  name,
  url,
  isClientOnly,
  size: name.length,
  sha1: createHash('sha1').update(name).digest('hex')
})

const own = mod('own.jar', OWN_ASSET)
const visual = mod('visual.jar', PUBLIC_MOD, true)
const packOf = (...files: ModFile[]): ModPack => ({ loader: 'forge', loaderVersion: '47.4.28', files })
const access = { repo: { owner: 'ana', name: 'mundo' }, credentials: { token: 'test-token', onUnauthorized: () => undefined } }

describe('installMods', () => {
  let root: string
  const logins: Record<string, string | null> = {}
  let extrasGameDirs: string[] = []
  let findLocal: FindLocalMod = async () => undefined
  const install = (pack: ModPack) =>
    installMods(pack, join(root, 'game'), access, () => undefined, new AbortController().signal, (file) => findLocal(file), { cache: new ExtrasCache(join(root, 'extras-cache')), gameDirs: extrasGameDirs })
  const listMods = async (folder: string) => (await readdir(join(root, folder, 'mods'))).sort()

  beforeEach(async () => {
    findLocal = async () => undefined
    extrasGameDirs = []
    root = await mkdtemp(join(tmpdir(), 'mods-'))
    vi.stubGlobal('fetch', async (source: string | Request) => {
      const request = new Request(source)
      logins[request.url] = request.headers.get('authorization')
      const file = [own, visual].find((candidate) => candidate.url === request.url)!
      return new Response(file.name)
    })
  })

  afterEach(async () => {
    vi.unstubAllGlobals()
    await rm(root, { recursive: true, force: true })
  })

  it('downloads the list, removes what left it and keeps the player own mods', async () => {
    await install(packOf(own, visual))
    await writeFile(join(root, 'game', 'mods', 'minimap.jar'), 'added by the player')
    await install(packOf(own))
    expect(await listMods('game')).toEqual(['minimap.jar', 'own.jar'])
  })

  it('keeps a replaced jar and ignores paths outside the pack in an old record', async () => {
    await install(packOf(own))
    const game = join(root, 'game')
    await writeFile(join(game, 'mods', own.name), 'custom')
    await writeFile(join(game, 'personal.jar'), own.name)
    await writeFile(join(game, 'glub-glub-mods.json'), JSON.stringify({ jars: { [own.name]: own.sha1, '../personal.jar': own.sha1 } }))
    await install(packOf())
    expect(await readFile(join(game, 'personal.jar'), 'utf8')).toBe(own.name)
    expect(await readFile(join(game, 'mods', own.name), 'utf8')).toBe('custom')
  })

  it('brings the news of the pack without resetting what the game and the player set', async () => {
    const game = join(root, 'game')
    const extrasUrl = 'https://cdn.example.com/extras.zip'
    const build = async (files: Record<string, string>) => {
      const content = await mkdtemp(join(root, 'content-'))
      for (const [file, text] of Object.entries(files)) {
        await mkdir(dirname(join(content, file)), { recursive: true })
        await writeFile(join(content, file), text)
      }
      const archive = join(content, 'extras.zip')
      await zipFolders(content, ['config', 'kubejs', 'mapmod'], archive)
      const bytes = await readFile(archive)
      vi.stubGlobal('fetch', async () => new Response(bytes))
      return { sha1: createHash('sha1').update(bytes).digest('hex'), size: bytes.length, url: extrasUrl }
    }
    const read = (file: string) => readFile(join(game, file), 'utf8')
    const setup = 'config/display.toml'
    const first = { [setup]: 'fps = 60\nsetupDoneFor = "owner"\n', 'config/video.toml': 'blur = 1\n', 'config/jei/world/a.json': 'owner', 'kubejs/a.js': '1', 'mapmod/marks.txt': 'spawn', 'mapmod/theme.txt': 'dark' }
    await install({ ...packOf(), extras: await build(first) })
    expect(await read(setup)).toBe(first[setup])

    await writeFile(join(game, setup), 'fps = 144\nsetupDoneFor = "mine"\n')
    await writeFile(join(game, 'config/video.toml'), 'blur = 9\n')
    await writeFile(join(game, 'config/jei/world/a.json'), 'mine')
    await writeFile(join(game, 'mapmod/marks.txt'), 'spawn, my house')
    await install({ ...packOf(), extras: await build({ ...first, [setup]: 'fps = 30\nsetupDoneFor = "owner"\n', 'config/jei/world/a.json': 'owner 2', 'kubejs/a.js': '2', 'mapmod/marks.txt': 'spawn, mine', 'mapmod/theme.txt': 'light' }) })

    expect(await read(setup)).toBe('fps = 30\nsetupDoneFor = "mine"\n')
    expect(await readdir(game)).not.toContain('glub-glub-backup')
    expect(await read('config/video.toml')).toBe('blur = 9\n')
    expect(await read('config/jei/world/a.json')).toBe('mine')
    expect(await read('kubejs/a.js')).toBe('2')
    expect(await read('mapmod/marks.txt')).toBe('spawn, my house')
    expect(await read('mapmod/theme.txt')).toBe('light')

    const recordPath = join(game, 'glub-glub-mods.json')
    const { shippedExtras: _, ...olderRecord } = JSON.parse(await readFile(recordPath, 'utf8'))
    await writeFile(recordPath, JSON.stringify(olderRecord))
    await install({ ...packOf(), extras: await build({ ...first, 'config/video.toml': 'blur = 3\n', 'config/new.toml': 'new', 'kubejs/a.js': '3' }) })
    expect(await read('config/video.toml')).toBe('blur = 9\n')
    expect(await read('config/new.toml')).toBe('new')
    expect(await read('kubejs/a.js')).toBe('3')
  })

  it('copies what the player already has instead of downloading, but only when the content matches', async () => {
    const launcher = join(root, 'launcher')
    await mkdir(launcher)
    await writeFile(join(launcher, 'own.jar'), 'own.jar')
    await writeFile(join(launcher, 'visual.jar'), 'a different build')
    findLocal = createLocalModFinder([launcher])
    for (const url of Object.keys(logins)) delete logins[url]
    await install(packOf(own, visual))
    expect(await listMods('game')).toEqual(['own.jar', 'visual.jar'])
    expect(Object.keys(logins)).toEqual([PUBLIC_MOD])
  })

  it('puts back a jar changed in place by another program', async () => {
    await install(packOf(own))
    await writeFile(join(root, 'game', 'mods', 'own.jar'), 'truncated')
    await install(packOf(own))
    expect(await readFile(join(root, 'game', 'mods', 'own.jar'), 'utf8')).toBe('own.jar')
  })

  it('repairs a same-size write through another name without overwriting that name', async () => {
    await install(packOf(own))
    const jar = join(root, 'game', 'mods', own.name)
    const other = join(root, 'other.jar')
    await link(jar, other)
    await writeFile(other, 'new.jar')
    await utimes(other, 100, 100)
    await install(packOf(own))
    expect(await readFile(jar, 'utf8')).toBe('own.jar')
    expect(await readFile(other, 'utf8')).toBe('new.jar')
  })

  it('sends the login only to the group assets', async () => {
    await install(packOf(own, visual))
    expect(logins).toEqual({ [OWN_ASSET]: 'Bearer test-token', [PUBLIC_MOD]: null })
  })

  it('leaves client-only mods out of the server', async () => {
    await install(packOf(own, visual))
    await copyModsToServer(packOf(own, visual), join(root, 'game'), join(root, 'server'), new AbortController().signal)
    expect(await listMods('server')).toEqual(['own.jar'])
  })

  it('removes settings the pack dropped and keeps the ones the player added', async () => {
    const source = join(root, 'source')
    const archivePath = join(root, 'extras.zip')
    const extrasUrl = 'https://cdn.example.com/extras.zip'
    const buildExtras = async (...files: string[]) => {
      await rm(source, { recursive: true, force: true })
      await mkdir(join(source, 'config'), { recursive: true })
      for (const file of files) await writeFile(join(source, 'config', file), file)
      await zipFolders(source, ['config'], archivePath)
      const bytes = await readFile(archivePath)
      const modFetch = fetch
      vi.stubGlobal('fetch', async (source: string | Request) => (new Request(source).url === extrasUrl ? new Response(bytes) : modFetch(source)))
      return { sha1: createHash('sha1').update(bytes).digest('hex'), size: bytes.length, url: extrasUrl }
    }
    await install({ ...packOf(own), extras: await buildExtras('old.toml', 'changed.toml', 'kept.toml') })
    await writeFile(join(root, 'game', 'config', 'changed.toml'), 'set by the player')
    await writeFile(join(root, 'game', 'config', 'player.toml'), 'added by the player')
    await install({ ...packOf(own), extras: await buildExtras('kept.toml') })
    expect((await readdir(join(root, 'game', 'config'))).sort()).toEqual(['changed.toml', 'kept.toml', 'player.toml'])
  })

  it('takes no jar out of the archive of settings', async () => {
    const content = join(root, 'content')
    for (const file of ['kubejs/a.js', 'mods/hidden.jar']) {
      await mkdir(dirname(join(content, file)), { recursive: true })
      await writeFile(join(content, file), file)
    }
    await zipFolders(content, ['kubejs', 'mods'], join(root, 'extras.zip'))
    const bytes = await readFile(join(root, 'extras.zip'))
    vi.stubGlobal('fetch', async () => new Response(bytes))
    await install({ ...packOf(), extras: { sha1: createHash('sha1').update(bytes).digest('hex'), size: bytes.length, url: 'https://cdn.example.com/extras.zip' } })
    expect(await readFile(join(root, 'game', 'kubejs', 'a.js'), 'utf8')).toBe('kubejs/a.js')
    expect(await listMods('game')).toEqual([])
  })

  it('refuses a loader version that points at a file', () => {
    expect(() => assertSafePack({ ...packOf(own), loaderVersion: '1/../../../world/run' })).toThrow()
  })

  it('refuses a name that leaves the mods folder or an address that is not https', () => {
    expect(() => assertSafePack(packOf({ ...own, name: '..\\..\\run.jar' }))).toThrow()
    expect(() => assertSafePack(packOf({ ...own, url: 'file:///c:/run.jar' }))).toThrow()
  })
})

describe('requestFor a group in Google Drive', () => {
  const credentials = { kind: 'google-drive' as const, login: 'ana@x.com', sessionId: 's', readAccessToken: async () => 'segredo', onUnauthorized: () => undefined }
  const driveAccess = { repo: { owner: 'ana@x.com', name: 'mundo', driveFolderId: 'pasta' }, credentials }

  it('sends the login to Drive files and nowhere else', async () => {
    const own = await requestFor('https://www.googleapis.com/drive/v3/files/abc_1-2?alt=media', driveAccess)
    expect((own as Request).headers.get('Authorization')).toBe('Bearer segredo')
    for (const url of ['https://www.googleapis.com.mau.site/drive/v3/files/abc?alt=media', 'https://cdn.modrinth.com/a.jar', 'https://www.googleapis.com/drive/v3/files/abc?alt=media&x=https://mau.site']) {
      expect(await requestFor(url, driveAccess)).toBe(url)
    }
  })
})
