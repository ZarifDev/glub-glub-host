import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { findCurseForgeGameDir, saveCurseForgeInstance, type CurseForgeInstance } from './curseforge-instance'
import { prismInstanceId } from './prism-instance'

const repo = { owner: 'amigos', name: 'mundo' }
const instance: CurseForgeInstance = {
  id: prismInstanceId(repo),
  name: 'mundo',
  minecraftVersion: '1.20.1',
  pack: { loader: 'forge', loaderVersion: '47.4.28', files: [] },
  memoryMb: 6000,
  packCopies: [],
  readForgeProfile: async () => ({ versionJson: '{"id":"1.20.1-forge-47.4.28"}', installProfileJson: '{}' })
}

describe('saveCurseForgeInstance', () => {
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
})
