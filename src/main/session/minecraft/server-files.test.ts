import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_SERVER_OPTIONS } from '../../../shared/initial-states'
import { chunkDistances, prepareServerFiles, withServerProperty } from './server-files'

describe('dedicated server performance', () => {
  it.each([
    [{ ...DEFAULT_SERVER_OPTIONS, viewDistance: 7, simulationDistance: 4 }, 12],
    [{ ...DEFAULT_SERVER_OPTIONS, viewDistance: 7, simulationDistance: 7 }, 12],
    [{ ...DEFAULT_SERVER_OPTIONS, viewDistance: 7, simulationDistance: 7, areDistancesChosen: true }, 7],
    [{ ...DEFAULT_SERVER_OPTIONS, viewDistance: 7, simulationDistance: 4, areDistancesChosen: true }, 4],
    [{ ...DEFAULT_SERVER_OPTIONS, viewDistance: 10, simulationDistance: 4 }, 4]
  ])('raises only the old default simulation (%j)', (options, simulation) => {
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
      await prepareServerFiles(dir, true, { ...DEFAULT_SERVER_OPTIONS, viewDistance: 10, simulationDistance: 6 })
      const properties = await readFile(path, 'utf8')
      expect(properties.split(/\r?\n/)).toEqual(expect.arrayContaining([
        'view-distance=10', 'simulation-distance=6', 'sync-chunk-writes=false', 'max-tick-time=300000', `network-compression-threshold=${expected}`
      ]))
      await prepareServerFiles(dir, true, undefined)
      const legacy = await readFile(path, 'utf8')
      expect(legacy).toContain('view-distance=20')
      expect(legacy).toContain('simulation-distance=12')
      expect(legacy.match(/network-compression-threshold=/g)).toHaveLength(1)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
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
