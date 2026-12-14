import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repairFromPrevious } from './damaged-files'
import { diskFile } from './local-files'

describe('files emptied by a power cut', () => {
  it('come back from the previous version, or are named to be taken from the group', async () => {
    const root = await mkdtemp(join(tmpdir(), 'damaged-'))
    const names = ['world/level.dat', 'glub-glub-host.json', 'world/region/r.0.0.mca']
    const pathOf = (repoPath: string): string => join(root, repoPath.replaceAll('/', '-'))
    for (const name of names) await writeFile(pathOf(name), Buffer.alloc(32))
    await writeFile(pathOf('world/level.dat') + '_old', 'good')
    const files = new Map(names.map((name) => [name, diskFile(pathOf(name), 32, 0)]))

    const unrepaired = await repairFromPrevious(files, pathOf)

    expect([...unrepaired]).toEqual(['glub-glub-host.json'])
    expect(await readFile(pathOf('world/level.dat'), 'utf8')).toBe('good')
    await rm(root, { recursive: true, force: true })
  })
})
