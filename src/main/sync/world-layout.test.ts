import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { listLayoutFiles, localPathOf } from './world-layout'

describe('localPathOf', () => {
  it('maps world/ to the saves folder and the rest to the server folder', () => {
    const layout = { serverDir: join('C:', 'servidor'), worldDir: join('C:', 'saves', 'amigos') }
    expect(localPathOf(layout, 'world/region/r.0.0.mca')).toBe(join('C:', 'saves', 'amigos', 'region', 'r.0.0.mca'))
    expect(localPathOf(layout, 'server.properties')).toBe(join('C:', 'servidor', 'server.properties'))
    expect(localPathOf(layout, 'worldedit.json')).toBe(join('C:', 'servidor', 'worldedit.json'))
  })
})

describe('listLayoutFiles', () => {
  it('lists the world and the shared files of the server, and nothing else of its folder', async () => {
    const root = await mkdtemp(join(tmpdir(), 'layout-'))
    const files = ['servidor/server.properties', 'servidor/debug.txt', 'servidor/mods/a.jar', 'servidor/world/level.dat', 'saves/level.dat', 'saves/region/r.0.0.mca']
    for (const file of files) {
      await mkdir(dirname(join(root, file)), { recursive: true })
      await writeFile(join(root, file), file)
    }
    const listed = await listLayoutFiles({ serverDir: join(root, 'servidor'), worldDir: join(root, 'saves') })
    expect([...listed.keys()].sort()).toEqual(['server.properties', 'world/level.dat', 'world/region/r.0.0.mca'])
    expect((await listed.get('world/level.dat')!.read()).toString()).toBe('saves/level.dat')
    await rm(root, { recursive: true })
  })
})
