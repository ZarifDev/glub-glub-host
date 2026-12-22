import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { HostLock } from '../../../shared/contract'
import { findGoneGroups, listServer, listServerInGames, serverAddressOf, unlistServerInGames, withListedServer } from './server-list'

describe('server list', () => {
  const lock: HostLock = { login: 'ana', playerName: 'Ana', radminIp: '26.1.2.3', heartbeatAt: '', hasUnsentWorld: false }

  it('lists a hosting server even when its lock started with changes owed', () => {
    expect(serverAddressOf({ phase: 'remote-host', players: [], loginsInGame: [], host: { ...lock, hasUnsentWorld: true } })).toBe('26.1.2.3')
  })

  it('lists nothing while the host only uploads the world', () => {
    expect(serverAddressOf({ phase: 'remote-host', players: [], loginsInGame: [], host: { ...lock, radminIp: '', hasUnsentWorld: true } })).toBeUndefined()
  })


  it('takes out an entry left on a way that died, and only that one', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'servers-'))
    const path = join(folder, 'servers.dat')
    for (const spare of ['a.sa.e4mc.link', '127.0.0.1:25570', 'localhost']) {
      await listServer(path, 'mundo', spare)
      await listServer(path, 'mundo')
      expect((await readFile(path)).includes(spare)).toBe(false)
    }
    await listServer(path, 'mundo', '26.1.2.3')
    await listServer(path, 'mundo')
    expect((await readFile(path)).includes('26.1.2.3')).toBe(true)
  })

  it('starts over from a list a power cut left as zeros', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'servers-'))
    const path = join(folder, 'servers.dat')
    await writeFile(path, Buffer.alloc(64))
    await listServer(path, 'mundo', '26.1.2.3')
    expect((await readFile(path)).includes('26.1.2.3')).toBe(true)
  })

  it('adds the group once, then only moves its address', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'servers-'))
    const path = join(folder, 'servers.dat')
    await listServer(path, 'amigo', '10.0.0.1')
    await listServer(path, 'servidor', 'localhost')
    const added = await readFile(path)
    expect(withListedServer(added, 'servidor', 'localhost')).toBeUndefined()

    await listServer(path, 'servidor', '26.1.2.3')
    const moved = (await readFile(path)).toString('latin1')
    expect(moved).toContain('10.0.0.1')
    expect(moved).toContain('26.1.2.3')
    expect(moved).not.toContain('localhost')
    expect(moved.match(/servidor/g)).toHaveLength(1)
    await rm(folder, { recursive: true })
  })
})

describe('server list in every launcher', () => {
  it('writes where a game was played and leaves empty launcher paths alone', async () => {
    const root = await mkdtemp(join(tmpdir(), 'launchers-'))
    const [official, curseforge, neverPlayed] = ['official', 'curseforge', 'never'].map((name) => join(root, name))
    await mkdir(official)
    await mkdir(join(curseforge, 'mods'), { recursive: true })
    await mkdir(neverPlayed)
    await writeFile(join(official, 'options.txt'), '')

    await listServerInGames([official, curseforge, neverPlayed, join(root, 'missing')], 'servidor', '26.1.2.3')

    for (const dir of [official, curseforge]) expect((await readFile(join(dir, 'servers.dat'))).toString('latin1')).toContain('26.1.2.3')
    await expect(readFile(join(neverPlayed, 'servers.dat'))).rejects.toThrow()
    await rm(root, { recursive: true })
  })
})

describe('server list of a group left or renamed', () => {
  it('takes only that entry out, wherever it was listed', async () => {
    const root = await mkdtemp(join(tmpdir(), 'left-'))
    const path = join(root, 'servers.dat')
    await listServer(path, 'amigo', '10.0.0.1')
    await listServer(path, 'turma (Glub Glub)', '26.1.2.3')
    await listServer(path, 'outro', '10.0.0.2')

    await unlistServerInGames([root], 'turma (Glub Glub)')

    const expected = join(root, 'expected.dat')
    await listServer(expected, 'amigo', '10.0.0.1')
    await listServer(expected, 'outro', '10.0.0.2')
    expect(await readFile(path)).toEqual(await readFile(expected))
    await rm(root, { recursive: true })
  })

  it('keeps the entry while another group has the same name', () => {
    expect(findGoneGroups([{ name: 'turma' }, { name: 'velha' }], [{ name: 'turma' }])).toEqual([{ name: 'velha' }])
  })
})
