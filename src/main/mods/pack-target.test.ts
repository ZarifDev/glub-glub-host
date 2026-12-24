import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { zipFolders } from './pack-archive'
import { readPackTarget } from './pack-target'

let root = ''
beforeEach(async () => void (root = await mkdtemp(join(tmpdir(), 'glub-target-'))))
afterEach(() => rm(root, { recursive: true, force: true }))

it('knows the version of a Prism instance and of a CurseForge profile', async () => {
  const forge = { uid: 'net.minecraftforge', version: '47.4.20' }
  await mkdir(join(root, 'prism', 'minecraft', 'mods'), { recursive: true })
  await writeFile(join(root, 'prism', 'mmc-pack.json'), JSON.stringify({ components: [{ uid: 'net.minecraft', version: '1.20.1' }, forge] }))
  expect(await readPackTarget(join(root, 'prism', 'minecraft'))).toEqual({ minecraftVersion: '1.20.1', loader: 'forge' })

  const profile = join(root, 'curseforge', 'pack')
  await mkdir(join(profile, 'mods', 'META-INF'), { recursive: true })
  await writeFile(join(profile, 'minecraftinstance.json'), JSON.stringify({ gameVersion: '1.19.2' }))
  await writeFile(join(profile, 'mods', 'META-INF', 'mods.toml'), 'modLoader="javafml"')
  await zipFolders(join(profile, 'mods'), ['META-INF'], join(profile, 'mods', 'um.jar'))
  expect(await readPackTarget(profile)).toEqual({ minecraftVersion: '1.19.2', loader: 'forge' })
})

it('leaves the choice to the person when nothing tells', async () => {
  await mkdir(join(root, 'mods'))
  expect(await readPackTarget(root)).toEqual({})
  expect(await readPackTarget(join(root, 'nada.zip'))).toEqual({})
})
