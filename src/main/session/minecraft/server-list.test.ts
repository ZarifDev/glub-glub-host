import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { listServer, withListedServer } from './server-list'

describe('server list', () => {
  it('adds the group once, then only moves its address', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'servers-'))
    const path = join(folder, 'servers.dat')
    await listServer(path, 'amigo', '10.0.0.1')
    await listServer(path, 'grupo', 'localhost')
    const added = await readFile(path)
    expect(withListedServer(added, 'grupo', 'localhost')).toBeUndefined()

    await listServer(path, 'grupo', '26.1.2.3')
    const moved = (await readFile(path)).toString('latin1')
    expect(moved).toContain('10.0.0.1')
    expect(moved).toContain('26.1.2.3')
    expect(moved).not.toContain('localhost')
    expect(moved.match(/grupo/g)).toHaveLength(1)
    await rm(folder, { recursive: true })
  })
})
