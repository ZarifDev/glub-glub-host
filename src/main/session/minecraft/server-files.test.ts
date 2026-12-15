import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_SERVER_OPTIONS, LIGHTWEIGHT_DISTANCES } from '../../../shared/initial-states'
import { prepareServerFiles, withServerProperty } from './server-files'

describe('dedicated server performance', () => {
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
      await prepareServerFiles(dir, true, { ...DEFAULT_SERVER_OPTIONS, ...LIGHTWEIGHT_DISTANCES })
      const properties = await readFile(path, 'utf8')
      expect(properties.split(/\r?\n/)).toEqual(expect.arrayContaining([
        'view-distance=7', 'simulation-distance=4', 'sync-chunk-writes=false', `network-compression-threshold=${expected}`
      ]))
      await prepareServerFiles(dir, true, undefined)
      const legacy = await readFile(path, 'utf8')
      expect(legacy).toContain('view-distance=10')
      expect(legacy).toContain('simulation-distance=6')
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
