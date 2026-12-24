import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { findCurseForgeGameDir, saveCurseForgeInstance, saveUnmoddedCurseForgeInstance, type CurseForgeInstance } from './curseforge-instance'
import { prismInstanceId } from './prism-instance'

const repo = { owner: 'amigos', name: 'mundo' }
const instance: CurseForgeInstance = {
  id: prismInstanceId(repo),
  name: 'mundo',
  minecraftVersion: '1.20.1',
  pack: { loader: 'forge', loaderVersion: '47.4.28', files: [] },
  memoryMb: 6000,
  packCopies: [],
  installForge: async () => {},
  readLoaderProfile: async () => ({ versionJson: '{"id":"1.20.1-forge-47.4.28"}', installProfileJson: '{}' })
}

describe('saveCurseForgeInstance', () => {
  it('uses the configured root for both the instance and Forge, preserving the profile if install fails', async () => {
    const app = await mkdtemp(join(tmpdir(), 'cf-'))
    try {
      const root = join(app, 'Meus jogos', 'Instalação')
      await mkdir(join(root, 'Instances'), { recursive: true })
      await writeFile(join(app, 'storage.json'), JSON.stringify({ 'minecraft-settings': { minecraftRoot: root } }))
      const installed: string[] = []
      const folder = await saveCurseForgeInstance(app, { ...instance, installForge: async dir => void installed.push(dir) })
      expect(folder).toBe(join(root, 'Instances', instance.id))
      expect(installed).toEqual([join(root, 'Install')])
      const file = join(folder!, 'minecraftinstance.json')
      const before = await readFile(file, 'utf8')
      await expect(saveCurseForgeInstance(app, { ...instance, installForge: async () => { throw new Error('offline') } })).rejects.toThrow('offline')
      expect(await readFile(file, 'utf8')).toBe(before)
    } finally {
      await rm(app, { recursive: true })
    }
  })

  it.each([
    ['neoforge', '21.1.200', 'neoforge-21.1.200', 6, '{0}\\libraries\\net\\neoforged\\neoforge\\21.1.200', true],
    ['fabric', '0.16.9', 'fabric-0.16.9-1.21.1', 4, '{0}\\libraries\\net\\fabricmc\\fabric-loader\\0.16.9', false],
    ['quilt', '0.26.4', 'quilt-0.26.4-1.21.1', 5, '{0}\\libraries\\org\\quiltmc\\quilt-loader\\0.26.4', false]
  ] as const)('makes a profile for %s too', async (loader, loaderVersion, name, type, librariesInstallLocation, isInstalled) => {
    const app = await mkdtemp(join(tmpdir(), 'cf-'))
    try {
      await mkdir(join(app, 'Instances'), { recursive: true })
      await writeFile(join(app, 'storage.json'), JSON.stringify({ 'minecraft-settings': { minecraftRoot: app } }))
      const installForge = vi.fn(async () => {})
      const request = { ...instance, minecraftVersion: '1.21.1', pack: { loader, loaderVersion, files: [] }, installForge }
      const folder = await saveCurseForgeInstance(app, request)
      const { baseModLoader } = JSON.parse(await readFile(join(folder!, 'minecraftinstance.json'), 'utf8'))
      expect(baseModLoader).toMatchObject({ name, type, librariesInstallLocation, minecraftVersion: '1.21.1' })
      expect(JSON.parse(baseModLoader.versionJson).id).toBe(name)
      expect(await saveCurseForgeInstance(app, request)).toBe(folder)
      expect(installForge).toHaveBeenCalledTimes(isInstalled ? 2 : 0)
    } finally {
      await rm(app, { recursive: true })
    }
  })

  it('makes a profile with only the game, and gives it its loader back once the group has mods', async () => {
    const app = await mkdtemp(join(tmpdir(), 'cf-'))
    try {
      await mkdir(join(app, 'Instances'), { recursive: true })
      await writeFile(join(app, 'storage.json'), JSON.stringify({ 'minecraft-settings': { minecraftRoot: app } }))
      const folder = (await saveUnmoddedCurseForgeInstance(app, instance))!
      const read = async () => JSON.parse(await readFile(join(folder, 'minecraftinstance.json'), 'utf8'))
      expect(await read()).toMatchObject({ gameVersion: '1.20.1', baseModLoader: null, isVanilla: true })
      await saveCurseForgeInstance(app, instance)
      expect(await read()).toMatchObject({ baseModLoader: { name: 'forge-47.4.28' }, isVanilla: false })
      await saveUnmoddedCurseForgeInstance(app, instance)
      expect((await read()).baseModLoader).toBeNull()
    } finally {
      await rm(app, { recursive: true })
    }
  })

  it('creates the profile where CurseForge keeps them, then only follows the loader', async () => {
    const root = await mkdtemp(join(tmpdir(), 'curse-'))
    const [app, moved] = [join(root, 'app'), join(root, 'jogos')]
    await mkdir(app, { recursive: true })
    await mkdir(join(moved, 'Instances'), { recursive: true })
    expect(await saveCurseForgeInstance(app, instance)).toBeUndefined()

    await writeFile(join(app, 'storage.json'), JSON.stringify({ 'minecraft-settings': JSON.stringify({ minecraftRoot: moved }) }))
    // The player's own profile with the pack: nothing is added beside it.
    const theirs = join(moved, 'Instances', 'mundo')
    await mkdir(theirs)
    await writeFile(join(theirs, 'minecraftinstance.json'), '{"name":"Mundo","gameVersion":"1.20.1","baseModLoader":{"name":"forge-47.4.28"}}')
    const before = await readFile(join(theirs, 'minecraftinstance.json'), 'utf8')
    expect(await saveCurseForgeInstance(app, { ...instance, packCopies: [theirs] })).toBeUndefined()
    await writeFile(join(theirs, 'minecraftinstance.json'), before.replace('47.4.28', '47.2.0'))
    const folder = (await saveCurseForgeInstance(app, { ...instance, packCopies: [theirs] }))!
    expect(await findCurseForgeGameDir(app, repo)).toBe(folder)
    const path = join(folder, 'minecraftinstance.json')
    const read = async () => JSON.parse(await readFile(path, 'utf8'))
    expect((await read()).baseModLoader.name).toBe('forge-47.4.28')
    expect((await read()).name).toBe('mundo (Glub Glub)')
    expect(await readFile(join(theirs, 'minecraftinstance.json'), 'utf8')).toBe(before.replace('47.4.28', '47.2.0'))
    expect(JSON.parse((await read()).baseModLoader.versionJson).id).toBe('forge-47.4.28')

    // What the player and CurseForge changed stays.
    await writeFile(path, JSON.stringify({ ...(await read()), name: 'Meu' }))
    await saveCurseForgeInstance(app, { ...instance, pack: { ...instance.pack, loaderVersion: '47.4.30' } })
    expect([(await read()).name, (await read()).baseModLoader.name]).toEqual(['Meu', 'forge-47.4.30'])
    // 47.4.3 is not the 47.4.30 already there, though the name starts the same.
    await saveCurseForgeInstance(app, { ...instance, pack: { ...instance.pack, loaderVersion: '47.4.3' } })
    expect((await read()).baseModLoader.name).toBe('forge-47.4.3')
    await rm(root, { recursive: true })
  })

  it('installs Forge itself and leaves CurseForge no step, also in a profile already saved with them', async () => {
    const root = await mkdtemp(join(tmpdir(), 'curse-'))
    await mkdir(join(root, 'Instances'), { recursive: true })
    await writeFile(join(root, 'storage.json'), JSON.stringify({ 'minecraft-settings': JSON.stringify({ minecraftRoot: root }) }))
    const installProfileJson = JSON.stringify({ processors: [{ sides: ['server'], args: ['{INSTALLER}'] }, { args: ['a'] }, { sides: ['client'], args: ['b'] }] })
    const installed: string[] = []
    const withServer = { ...instance, installForge: async (dir: string) => void installed.push(dir), readLoaderProfile: async () => ({ versionJson: '{}', installProfileJson }) }
    const path = join((await saveCurseForgeInstance(root, withServer))!, 'minecraftinstance.json')
    const read = async () => JSON.parse(await readFile(path, 'utf8'))
    const steps = async () => JSON.parse((await read()).baseModLoader.installProfileJson).processors.map((step: { args: string[] }) => step.args[0])
    expect(await steps()).toEqual([])
    expect(installed).toEqual([join(root, 'Install')])
    const saved = await read()
    await writeFile(path, JSON.stringify({ ...saved, baseModLoader: { ...saved.baseModLoader, installProfileJson } }))
    // CurseForge launches from its own copy, not from the profile's file.
    const cache = join(root, 'agent', 'GameInstances', 'MinecraftGameInstance.json')
    await mkdir(join(root, 'agent', 'GameInstances'), { recursive: true })
    const other = { installPath: join(root, 'Instances', 'outro'), baseModLoader: { installProfileJson } }
    const previous = { ...saved, gameVersion: '1.19.2', baseModLoader: { ...saved.baseModLoader, installProfileJson } }
    await writeFile(cache, JSON.stringify([other, previous, { ...saved, baseModLoader: { ...saved.baseModLoader, installProfileJson } }]))
    await saveCurseForgeInstance(root, withServer)
    expect(await steps()).toEqual([])
    const [untouched, old, ours] = JSON.parse(await readFile(cache, 'utf8'))
    expect(untouched).toEqual(other)
    expect(old).toEqual(previous)
    expect(JSON.parse(ours.baseModLoader.installProfileJson).processors).toEqual([])
    await rm(root, { recursive: true })
  })
})
