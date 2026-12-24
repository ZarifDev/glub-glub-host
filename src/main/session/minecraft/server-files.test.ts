import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { DEFAULT_SERVER_OPTIONS } from '../../../shared/initial-states'
import { chunkDistances, prepareServerFiles, readDedicatedProperties, withServerProperty } from './server-files'

describe('dedicated server performance', () => {
  it.each([
    [{ ...DEFAULT_SERVER_OPTIONS, viewDistance: 7, simulationDistance: 4 }, 10],
    [{ ...DEFAULT_SERVER_OPTIONS, viewDistance: 7, simulationDistance: 7 }, 10],
    [{ ...DEFAULT_SERVER_OPTIONS, viewDistance: 20, simulationDistance: 12 }, 10],
    [{ ...DEFAULT_SERVER_OPTIONS, viewDistance: 20, simulationDistance: 12, areDistancesChosen: true }, 12],
    [{ ...DEFAULT_SERVER_OPTIONS, viewDistance: 7, simulationDistance: 7, areDistancesChosen: true }, 7],
    [{ ...DEFAULT_SERVER_OPTIONS, viewDistance: 7, simulationDistance: 4, areDistancesChosen: true }, 4],
    [{ ...DEFAULT_SERVER_OPTIONS, viewDistance: 10, simulationDistance: 4 }, 4]
  ])('trades only what older versions picked for the default of the game (%j)', (options, simulation) => {
    expect(chunkDistances(options).simulationDistance).toBe(simulation)
  })

  it.each([
    [undefined, 256],
    [-1, 256],
    [3_000_000_000, 256],
    [0, 0],
    [512, 512]
  ])('uses the group distances and keeps enabled compression (%s)', async (threshold, expected) => {
    const dir = await mkdtemp(join(tmpdir(), 'glub-server-'))
    const path = join(dir, 'server.properties')
    try {
      if (threshold !== undefined) await writeFile(path, `network-compression-threshold=${threshold}\r\nview-distance=16\r\n`)
      await prepareServerFiles(dir, join(dir, 'world'), { minecraftVersion: '1.20.1', serverOptions: { ...DEFAULT_SERVER_OPTIONS, viewDistance: 10, simulationDistance: 6 } })
      const properties = await readFile(path, 'utf8')
      expect(properties.split(/\r?\n/)).toEqual(expect.arrayContaining([
        'view-distance=10', 'simulation-distance=6', 'sync-chunk-writes=false', 'max-tick-time=300000', `network-compression-threshold=${expected}`
      ]))
      await prepareServerFiles(dir, join(dir, 'world'), { minecraftVersion: '1.20.1' })
      const legacy = await readFile(path, 'utf8')
      expect(legacy).toContain('view-distance=10')
      expect(legacy).toContain('simulation-distance=10')
      expect(legacy.match(/network-compression-threshold=/g)).toHaveLength(1)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

it('opens with the choices of the group, then those of the file, and refuses what the game does not take', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'glub-server-'))
  try {
    const path = join(dir, 'server.properties')
    await writeFile(path, 'allow-flight=true\nmax-players=37\nspawn-protection=muito\nsync-chunk-writes=true\n')
    const chosenProperties = { 'max-tick-time': '-1', 'network-compression-threshold': '-1', 'player-idle-timeout': '5\nop-permission-level=4' }
    const options = { ...DEFAULT_SERVER_OPTIONS, chosenProperties: { ...chosenProperties, 'server-port': '1' } }
    const shown = await readDedicatedProperties(dir, options)
    await prepareServerFiles(dir, dir, { minecraftVersion: '1.20.1', serverOptions: options })
    const lines = (await readFile(path, 'utf8')).split('\n')
    expect(lines).toEqual(expect.arrayContaining([
      'max-tick-time=-1', 'network-compression-threshold=-1', 'allow-flight=true', 'max-players=37',
      'spawn-protection=16', 'player-idle-timeout=0', 'sync-chunk-writes=false', 'server-port=25565'
    ]))
    expect(lines).not.toContain('op-permission-level=4')
    // What the screen shows is what the server opens with.
    for (const [name, value] of Object.entries(shown)) expect(lines).toContain(`${name}=${value}`)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

// The smallest level.dat with a difficulty: Data { Difficulty }.
const levelDat = (difficulty: number): Buffer =>
  gzipSync(Buffer.concat([Buffer.from([10, 0, 0, 10, 0, 4]), Buffer.from('Data'), Buffer.from([1, 0, 10]), Buffer.from('Difficulty'), Buffer.from([difficulty, 0, 0])]))

it.each([
  [levelDat(3), 'hard'],
  [levelDat(0), 'peaceful'],
  [levelDat(9), 'easy'],
  [Buffer.from('cortado'), 'easy'],
  [undefined, 'easy']
])('opens with the difficulty of the world, and leaves the file as it is without one (%#)', async (level, expected) => {
  const dir = await mkdtemp(join(tmpdir(), 'glub-server-'))
  try {
    await writeFile(join(dir, 'server.properties'), 'difficulty=easy\n')
    if (level) await writeFile(join(dir, 'level.dat'), level)
    await prepareServerFiles(dir, dir, { minecraftVersion: '1.20.1', serverOptions: DEFAULT_SERVER_OPTIONS })
    expect(await readFile(join(dir, 'server.properties'), 'utf8')).toContain(`difficulty=${expected}\n`)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

it('opens in the mode of the world', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'glub-server-'))
  try {
    const creativeWorld = Buffer.concat([Buffer.from([10, 0, 0, 10, 0, 4]), Buffer.from('Data'), Buffer.from([3, 0, 8]), Buffer.from('GameType'), Buffer.from([0, 0, 0, 1, 0, 0])])
    await writeFile(join(dir, 'level.dat'), gzipSync(creativeWorld))
    await writeFile(join(dir, 'server.properties'), 'gamemode=survival\n')
    await prepareServerFiles(dir, dir, { minecraftVersion: '1.20.1', serverOptions: DEFAULT_SERVER_OPTIONS })
    expect(await readFile(join(dir, 'server.properties'), 'utf8')).toContain('gamemode=creative\n')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

describe('withServerProperty', () => {
  it('applies the same value to repeated Java properties without touching comments or other keys', () => {
    const properties = '# pvp=false\r\npvp=false\r\n pvp : false\r\npvp-extra=false\r\n'
    expect(withServerProperty(properties, 'pvp', 'true')).toBe('# pvp=false\r\npvp=true\r\npvp=true\r\npvp-extra=false\r\n')
  })

  it('replaces an existing value and appends a missing one', () => {
    expect(withServerProperty('motd=Oi\nserver-port=25570\n', 'server-port', '25565')).toBe('motd=Oi\nserver-port=25565\n')
    expect(withServerProperty('motd=Oi', 'server-ip', '')).toBe('motd=Oi\nserver-ip=\n')
  })
})
