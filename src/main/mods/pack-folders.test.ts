import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { findPackFolders, isPackFolderFile } from './pack-folders'

let root = ''
beforeEach(async () => void (root = await mkdtemp(join(tmpdir(), 'glub-folders-'))))
afterEach(() => rm(root, { recursive: true, force: true }))
const make = async (...folders: string[]) => {
  for (const folder of folders) await mkdir(join(root, 'game', folder), { recursive: true })
}

it('takes any folder that came with the pack, and none that playing made', async () => {
  await make('mods', 'config', 'pasta-de-um-mod-qualquer', 'saves')
  await delay(20)
  await make('logs', 'mapa-do-jogador', 'crash-reports', '.cache')
  expect((await findPackFolders(join(root, 'game'))).sort()).toEqual(['config', 'pasta-de-um-mod-qualquer'])
})

it('only trusts what the launcher wrote down when the folder was copied from elsewhere', async () => {
  await make('config', 'logs')
  await delay(20)
  await make('mods', 'armas', 'mapa-do-jogador')
  expect(await findPackFolders(join(root, 'game'))).toEqual(['config'])
  expect((await findPackFolders(join(root, 'game'), ['armas'])).sort()).toEqual(['armas', 'config'])
  await mkdir(join(root, 'mrpack'))
  await writeFile(join(root, 'mrpack', 'overrides.txt'), 'armas/uma.json\r\noptions.txt\r\nsaves/mundo/level.dat\r\n')
  expect((await findPackFolders(join(root, 'game'))).sort()).toEqual(['armas', 'config'])
})

it('never takes for the pack the maps the app itself brought, only what it wrote down', async () => {
  await make('config', 'mods', 'armas', 'mapa-do-jogador')
  await writeFile(join(root, 'game', 'glub-glub-settings.json'), 'true')
  expect(await findPackFolders(join(root, 'game'))).toEqual(['config'])
  await writeFile(join(root, 'game', 'glub-glub-mods.json'), JSON.stringify({ jars: {}, extraFiles: ['armas/uma.json'] }))
  expect((await findPackFolders(join(root, 'game'))).sort()).toEqual(['armas', 'config'])
})

it('takes everything out of a pack that never ran', async () => {
  await make('qualquer', 'config', 'saves')
  expect((await findPackFolders(join(root, 'game'))).sort()).toEqual(['config', 'qualquer'])
  expect(await findPackFolders(join(root, 'nada'))).toEqual([])
})

it('never lets a list write where the game, the launcher or the player keep theirs', () => {
  expect(isPackFolderFile('qualquer/a.json')).toBe(true)
  for (const file of ['mods/a.jar', 'Mods/a.jar', 'saves/m/level.dat', 'versions/a.json', 'options.txt', '.cache/a', 'glub-glub-backup/a', 'config/../mods/a.jar', '-x/a']) expect(isPackFolderFile(file)).toBe(false)
})
