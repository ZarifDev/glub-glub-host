import { link, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { SETTINGS_BACKUP_FOLDER } from '../../mods/settings-backups'
import { protectEntityTicks } from './entity-ticks'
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

let root: string
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'glub-entities-'))
})
afterEach(() => rm(root, { recursive: true, force: true }))

it.each(['Prism', 'CurseForge', 'official', 'dedicated'])('protects nearby entities in %s without stacking backups', async (profile) => {
  const game = join(root, profile)
  await mkdir(join(game, 'config', 'servercore'), { recursive: true })
  await writeFile(join(game, serverCore), activation)
  await writeFile(join(game, potato), distances)
  const prepare = () => profile === 'dedicated' ? prepareServerFiles(game, true) : protectEntityTicks(game)
  await prepare()
  await prepare()
  expect(await readFile(join(game, serverCore), 'utf8')).toBe(activation
    .replace(': 32', ': 64').replace(': 16', ': 32'))
  expect(await readFile(join(game, potato), 'utf8')).toBe(distances
    .replace('Width = 2', 'Width = 4').replace('false # spells', 'true # spells')
    .replace('TargetsAlwaysTick = false', 'TargetsAlwaysTick = true'))
  const backup = join(game, SETTINGS_BACKUP_FOLDER)
  expect(await readFile(join(backup, serverCore), 'utf8')).toBe(activation)
  expect(await readFile(join(backup, potato), 'utf8')).toBe(distances)
  expect(await readdir(join(backup, 'config', 'servercore'))).toEqual(['config.yml'])
})

it('leaves absent, disabled and redirected settings alone', async () => {
  await protectEntityTicks(root)
  expect(await readdir(root)).toEqual([])
  await mkdir(join(root, 'config', 'servercore'), { recursive: true })
  const disabled = activation.replace('enabled: true', 'enabled: false')
  await writeFile(join(root, serverCore), disabled)
  await protectEntityTicks(root)
  expect(await readFile(join(root, serverCore), 'utf8')).toBe(disabled)
  await writeFile(join(root, potato), distances)
  const profile = join(root, 'redirected')
  await mkdir(profile)
  await symlink(join(root, 'config'), join(profile, 'config'), 'junction')
  await protectEntityTicks(profile)
  expect(await readFile(join(root, potato), 'utf8')).toBe(distances)
})

it('backs off when a game opens or edits a config during preparation', async () => {
  await mkdir(join(root, 'config'))
  const path = join(root, potato)
  await writeFile(path, distances)
  await protectEntityTicks(root, async () => true)
  expect(await readFile(path, 'utf8')).toBe(distances)
  await protectEntityTicks(root, async () => {
    await writeFile(path, 'new')
    return false
  })
  expect(await readFile(path, 'utf8')).toBe('new')
})

it('never writes through a leftover linked partial', async () => {
  await mkdir(join(root, 'config'))
  const path = join(root, potato)
  const personal = join(root, 'personal')
  await writeFile(personal, 'preserve')
  await writeFile(path, distances)
  await link(personal, path + '.partial')
  await protectEntityTicks(root)
  expect(await readFile(path, 'utf8')).toBe(distances)
  expect(await readFile(personal, 'utf8')).toBe('preserve')
})
