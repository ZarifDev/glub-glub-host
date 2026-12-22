import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { listOpenGames } from '../mods/running-games'

const { spawn, openExternal, protocolName, paths } = vi.hoisted(() => ({
  spawn: vi.fn(), openExternal: vi.fn(async () => undefined), protocolName: vi.fn(() => 'CurseForge'), paths: { appData: '' }
}))
vi.mock('node:child_process', async (original) => ({ ...(await original<typeof import('node:child_process')>()), spawn }))
vi.mock('electron', () => ({ app: { getPath: () => paths.appData, getApplicationNameForProtocol: protocolName }, shell: { openExternal } }))
vi.mock('../mods/running-games', () => ({ listOpenGames: vi.fn(async () => []) }))

import { startPack } from './start-pack'

const PROFILE = '3c9fe76e-b68e-45fd-bc96-ba83ffa60ccc'
const prism = { launcher: 'prism', executable: 'prismlauncher.exe' } as const
const curseforge = { launcher: 'curseforge', executable: 'CurseForge.exe' } as const
let root: string
let games: { group: string; own: string; curse: string; official: string }

async function game(dir: string, playedAt: string): Promise<string> {
  await mkdir(join(dir, 'logs'), { recursive: true })
  await writeFile(join(dir, 'logs', 'latest.log'), '')
  await utimes(join(dir, 'logs', 'latest.log'), new Date(playedAt), new Date(playedAt))
  return dir
}

beforeEach(async () => {
  vi.clearAllMocks()
  spawn.mockImplementation(() => ({ once: (event: string, run: () => void) => event === 'spawn' && run(), unref: () => undefined }))
  root = paths.appData = await mkdtemp(join(tmpdir(), 'start-pack-'))
  await mkdir(join(root, 'PrismLauncher'))
  await writeFile(join(root, 'PrismLauncher', 'prismlauncher.cfg'), 'InstanceDir=instances\n')
  await mkdir(join(root, 'CurseForge'))
  await writeFile(join(root, 'CurseForge', 'storage.json'), JSON.stringify({ 'minecraft-settings': { minecraftRoot: join(root, 'curse') } }))
  const instances = join(root, 'PrismLauncher', 'instances')
  games = {
    group: await game(join(instances, 'glub-glub-Servidor', 'minecraft'), '2026-01-02'),
    own: await game(join(instances, 'Meu Pack', 'minecraft'), '2026-01-01'),
    curse: await game(join(root, 'curse', 'Instances', 'pack'), '2026-01-03'),
    official: await game(join(root, 'jogo'), '2026-01-04')
  }
  await writeFile(join(games.curse, 'minecraftinstance.json'), JSON.stringify({ guid: PROFILE, gameTypeID: 432 }))
})
afterEach(() => rm(root, { recursive: true, force: true }))

it('starts in Prism the copy played last there, once', async () => {
  expect(await startPack(prism, Object.values(games))).toBe(true)
  expect(spawn).toHaveBeenCalledExactlyOnceWith('prismlauncher.exe', ['--launch', 'glub-glub-Servidor'], expect.anything())
  // Another click while the game is on its way.
  expect(await startPack(prism, Object.values(games))).toBe(false)
  expect(spawn).toHaveBeenCalledTimes(1)
})

it('starts the profile in CurseForge by its own link, only when CurseForge answers for it', async () => {
  protocolName.mockReturnValueOnce('')
  expect(await startPack(curseforge, Object.values(games))).toBe(false)
  expect(openExternal).not.toHaveBeenCalled()
  expect(await startPack(curseforge, Object.values(games))).toBe(true)
  expect(openExternal).toHaveBeenCalledExactlyOnceWith(`curseforge://launch-game?instanceId=${PROFILE}&gameId=432`)
})

it('leaves it to opening the launcher when there is nothing to start', async () => {
  expect(await startPack({ launcher: 'minecraft', executable: 'MinecraftLauncher.exe' }, Object.values(games))).toBe(false)
  expect(await startPack(prism, [games.curse, games.official])).toBe(false)
  vi.mocked(listOpenGames).mockResolvedValueOnce([{ dir: games.group, startedAt: 0 }])
  expect(await startPack(prism, [games.group])).toBe(false)
  await writeFile(join(games.curse, 'minecraftinstance.json'), JSON.stringify({ guid: 'x&calc', gameTypeID: 432 }))
  expect(await startPack(curseforge, [games.curse])).toBe(false)
  expect(spawn).not.toHaveBeenCalled()
  expect(openExternal).not.toHaveBeenCalled()
})
