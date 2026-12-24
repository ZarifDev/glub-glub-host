import { link, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { SETTINGS_BACKUP_FOLDER } from '../../mods/settings-backups'
import { restoreEntityTicks } from './entity-ticks'
import { prepareServerFiles } from './server-files'

const serverCore = join('config', 'servercore', 'config.yml')
const potato = join('config', 'doespotatotick-common.toml')
const activation = [
  'activation-range:',
  '  enabled: true',
  '  skip-non-immune: true',
  '  default-activation-type:',
  '    activation-range: 16 # default',
  '  custom-activation-types:',
  "    - name: 'custom'",
  '      activation-range: 32',
  '      entity-matcher:',
  "        - 'typeof:monster'",
  "    - name: 'farm'",
  '      activation-range: 16',
  '      entity-matcher:',
  "        - 'typeof:animal'",
  "    - name: 'long'",
  '      activation-range: 96',
  'other:',
  '    activation-range: 8'
].join('\r\n')
const distances = [
  '[DoesPotatoTickConfig."Entity Ticking Settings"."Distance Settings"]',
  '  MaxTickableChunkDistanceInHorizontalWidth = 2',
  '  MaxTickableChunkDistanceInVerticalHeight = 20',
  '[DoesPotatoTickConfig."Entity Ticking Settings"."Always Tick Settings".Entities."Fast Ignore"]',
  '  ProjectilesAlwaysTick = false # spells',
  '  ProjectileTargetsAlwaysTick = false',
  '[Other]',
  '  ProjectilesAlwaysTick = false'
].join('\n')

// As earlier versions of the app left them.
const adjustedActivation = activation.replace(': 32', ': 64').replace(': 16', ': 32')
const adjustedDistances = distances
  .replace('Width = 2', 'Width = 4').replace('false # spells', 'true # spells')
  .replace('TargetsAlwaysTick = false', 'TargetsAlwaysTick = true')

let root: string
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'glub-entities-'))
})
afterEach(() => rm(root, { recursive: true, force: true }))

const isPlaying = async () => true
const isIdle = async () => false

async function writeSetting(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, text)
}

async function adjustedGame(name: string): Promise<string> {
  const game = join(root, name)
  await writeSetting(join(game, serverCore), adjustedActivation)
  await writeSetting(join(game, potato), adjustedDistances)
  await writeSetting(join(game, SETTINGS_BACKUP_FOLDER, serverCore), activation)
  await writeSetting(join(game, SETTINGS_BACKUP_FOLDER, potato), distances)
  return game
}

it('gives the games back what the pack ships, also where only another game has the copy', async () => {
  const game = await adjustedGame('first')
  const copied = await adjustedGame('second')
  await rm(join(copied, SETTINGS_BACKUP_FOLDER), { recursive: true })
  for (let pass = 0; pass < 2; pass++) await restoreEntityTicks([game, copied], isIdle)
  for (const dir of [game, copied]) {
    expect(await readFile(join(dir, serverCore), 'utf8')).toBe(activation)
    expect(await readFile(join(dir, potato), 'utf8')).toBe(distances)
  }
})

it('opens the dedicated server with the settings of the pack', async () => {
  const adjusted = await adjustedGame('dedicated')
  const fresh = join(root, 'fresh')
  await writeSetting(join(fresh, serverCore), activation)
  await writeSetting(join(fresh, potato), distances)
  for (const server of [adjusted, fresh]) {
    await prepareServerFiles(server, join(server, 'world'), { minecraftVersion: '1.20.1' })
    expect(await readFile(join(server, serverCore), 'utf8')).toBe(activation)
    expect(await readFile(join(server, potato), 'utf8')).toBe(distances)
  }
  expect(await readdir(fresh)).not.toContain(SETTINGS_BACKUP_FOLDER)
})

it('keeps the automatic control off when going back', async () => {
  const game = join(root, 'dynamic')
  const dynamic = 'dynamic:\r\n  enabled: true\r\n'
  const settled = dynamic.replace('true', 'false')
  await writeSetting(join(game, serverCore), settled + adjustedActivation)
  await writeSetting(join(game, SETTINGS_BACKUP_FOLDER, serverCore), dynamic + activation)
  await restoreEntityTicks([game], isIdle)
  expect(await readFile(join(game, serverCore), 'utf8')).toBe(settled + activation)
})

it('leaves absent and redirected settings alone', async () => {
  await restoreEntityTicks([root], isIdle)
  expect(await readdir(root)).toEqual([])
  const game = await adjustedGame('linked')
  const profile = join(root, 'redirected')
  await mkdir(profile)
  await symlink(join(game, 'config'), join(profile, 'config'), 'junction')
  await symlink(join(game, SETTINGS_BACKUP_FOLDER), join(profile, SETTINGS_BACKUP_FOLDER), 'junction')
  await restoreEntityTicks([profile], isIdle)
  expect(await readFile(join(game, potato), 'utf8')).toBe(adjustedDistances)
})

it('leaves what the player changed and waits for an open game', async () => {
  const game = await adjustedGame('played')
  await restoreEntityTicks([game], isPlaying)
  expect(await readFile(join(game, serverCore), 'utf8')).toBe(adjustedActivation)
  const chosen = adjustedActivation.replace(': 96', ': 80')
  await writeFile(join(game, serverCore), chosen)
  await restoreEntityTicks([game], async () => {
    await writeFile(join(game, potato), 'new')
    return false
  })
  expect(await readFile(join(game, serverCore), 'utf8')).toBe(chosen)
  expect(await readFile(join(game, potato), 'utf8')).toBe('new')
})

it('never writes through a leftover linked partial', async () => {
  const game = await adjustedGame('partial')
  const personal = join(root, 'personal')
  await writeFile(personal, 'preserve')
  await link(personal, join(game, potato) + '.partial')
  await restoreEntityTicks([game], isIdle)
  expect(await readFile(join(game, potato), 'utf8')).toBe(adjustedDistances)
  expect(await readFile(personal, 'utf8')).toBe('preserve')
})
