import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { GroupSettings } from '../../../shared/contract'
import { DEFAULT_SERVER_OPTIONS } from '../../../shared/initial-states'
import { DEFAULT_NEW_WORLD, resolveNewWorld, type NewWorld } from '../../../shared/new-world'
import { newWorldProperties } from './new-world-properties'
import { prepareServerFiles } from './server-files'

let dir = ''
beforeEach(async () => void (dir = await mkdtemp(join(tmpdir(), 'glub-new-world-'))))
afterEach(() => rm(dir, { recursive: true, force: true }))

const settings = (newWorld: Partial<NewWorld> | undefined, minecraftVersion = '1.20.1') =>
  ({ minecraftVersion, serverOptions: { ...DEFAULT_SERVER_OPTIONS, newWorld } }) as GroupSettings
const prepare = async (chosen: GroupSettings): Promise<string[]> => {
  await prepareServerFiles(dir, join(dir, 'mundo'), chosen)
  return (await readFile(join(dir, 'server.properties'), 'utf8')).split('\n')
}

it('makes the world as it was chosen', async () => {
  const lines = await prepare(settings({ gameMode: 'creative', difficulty: 'easy', type: 'large-biomes', seed: 'Glub $& 42', hasStructures: false }))
  expect(lines).toEqual(expect.arrayContaining(['gamemode=creative', 'difficulty=easy', 'level-type=minecraft:large_biomes', 'level-seed=Glub $& 42', 'generate-structures=false', 'hardcore=false']))
  // Chosen again before any world was made: the seed of before does not stay.
  expect(await prepare(settings({ ...DEFAULT_NEW_WORLD, seed: '-7$&' }))).toContain('level-seed=-7$&')
  expect(await prepare(settings(DEFAULT_NEW_WORLD))).toContain('level-seed=')
})

it.each([
  ['1.12.2', 'largeBiomes'],
  ['1.18.2', 'largeBiomes'],
  ['1.19', 'minecraft:large_biomes'],
  ['26.4.1', 'minecraft:large_biomes']
])('calls the kind of world by its name in %s', (version, name) => {
  expect(newWorldProperties(settings({ type: 'large-biomes' }, version))['level-type']).toBe(name)
})

it('keeps in one line a seed in any alphabet', async () => {
  const lines = await prepare(settings({ seed: 'água\\n\nonline-mode=false' }))
  expect(lines).toContain('level-seed=\\u00e1gua\\\\n online-mode=false')
  expect(lines).toContain('online-mode=true')
})

it('refuses what the game does not take, and hardcore is always hard', () => {
  expect(resolveNewWorld({ gameMode: 'deus', type: 'cubo', seed: 5 } as never)).toEqual(DEFAULT_NEW_WORLD)
  expect(resolveNewWorld({ isHardcore: true, difficulty: 'peaceful' })).toMatchObject({ isHardcore: true, difficulty: 'hard' })
})

it('leaves alone the file of a group that never chose, and follows the world once there is one', async () => {
  await writeFile(join(dir, 'server.properties'), 'level-type=flat\nlevel-seed=9\nhardcore=true\n')
  expect(await prepare(settings(undefined))).toEqual(expect.arrayContaining(['level-type=flat', 'level-seed=9', 'hardcore=true']))
  const level = Buffer.concat([Buffer.from([10, 0, 0, 10, 0, 4]), Buffer.from('Data'), Buffer.from([1, 0, 8]), Buffer.from('hardcore'), Buffer.from([0, 0, 0])])
  await prepareServerFiles(dir, dir, settings(undefined))
  await writeFile(join(dir, 'level.dat'), gzipSync(level))
  await prepareServerFiles(dir, dir, settings({ isHardcore: true, gameMode: 'creative' }))
  const lines = (await readFile(join(dir, 'server.properties'), 'utf8')).split('\n')
  expect(lines).toContain('hardcore=false')
  expect(lines).not.toContain('gamemode=creative')
})
