import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Group } from '../../shared/contract'
import { DEFAULT_SETTINGS } from '../../shared/initial-states'
import { findLocalGroupFolders, trashLocalGroup } from './trash-local-group'

const electron = vi.hoisted(() => ({ userData: '', trashItem: vi.fn(async (_path: string) => undefined) }))
vi.mock('electron', () => ({ app: { getPath: () => electron.userData }, shell: { trashItem: electron.trashItem } }))

let root = ''
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'glub-trash-'))
  electron.userData = root
  electron.trashItem.mockReset().mockResolvedValue(undefined)
})
afterEach(() => rm(root, { recursive: true, force: true }))

const group: Group = { owner: 'Ana', name: 'Casa', radminNetwork: '', radminPassword: '', worldFolder: 'Casa' }
const places = () => ({ settings: { ...DEFAULT_SETTINGS, savesDir: join(root, 'saves'), backupsDir: join(root, 'copias') }, prismDir: join(root, 'prism'), curseForgeDir: join(root, 'curseforge') })
const make = async (...path: string[]): Promise<string> => {
  const folder = join(root, ...path)
  await mkdir(folder, { recursive: true })
  return folder
}

it('takes what the app made for the group and nothing of the others', async () => {
  const own = [await make('saves', 'Casa'), await make('copias', 'Glub Glub Backups', 'Ana-Casa'), await make('prism', 'instances', 'glub-glub-ana-casa'), await make('servers', 'ana', 'casa')]
  await writeFile(join(root, 'prism', 'prismlauncher.cfg'), 'InstanceDir=instances')
  await make('saves', 'Outro')
  await make('copias', 'Glub Glub Backups', 'Ana-Outro')
  await make('prism', 'instances', 'meu-pack')
  await make('servers', 'ana', 'outro')
  expect((await findLocalGroupFolders(group, places())).sort()).toEqual(own.sort())
})

it('never leaves the saves folder, whatever the saved name of the world', async () => {
  await make('saves')
  for (const worldFolder of ['', '.', '..', '../saves', undefined]) expect(await findLocalGroupFolders({ ...group, worldFolder }, places())).toEqual([])
})

it('goes on past a folder that is open and tells something was left', async () => {
  await make('saves', 'Casa')
  await make('servers', 'ana', 'casa')
  electron.trashItem.mockRejectedValueOnce(new Error('em uso'))
  expect(await trashLocalGroup(group, places())).toBe(false)
  expect(electron.trashItem).toHaveBeenCalledTimes(2)
})
