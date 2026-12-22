import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { unifyServerData } from './server-data'

const SERVER = 'turma (Glub Glub)'
const WORLD = 'mw$1185706512_2.txt'
const roots: string[] = []
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})

async function game(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'data-'))
  roots.push(root)
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true })
    await writeFile(join(root, path), content)
  }
  return root
}
const waypoints = (address: string) => `xaero/minimap/Multiplayer_${address}/dim%0/${WORLD}`
const region = (address: string) => `xaero/world-map/Multiplayer_${address}/null/mw$1185706512/0_0.zip`
const bookmarks = (slug: string) => `config/jei/world/server/${SERVER} (${slug})/bookmarks.json`
const read = (dir: string, path: string) => readFile(join(dir, path), 'utf8')

describe('data kept by server address', () => {
  it('ends up whole under the one address, with nothing lost', async () => {
    const dir = await game({
      [waypoints('localhost')]: '#\nwaypoint:Mine:M:1\n',
      [waypoints('26.1.2.3')]: 'sets:gui.xaero_default:base\n#\nwaypoint:Casa:C:2\nwaypoint:Mine:M:1\n',
      [waypoints('127.0.0.1')]: 'waypoint:Morte:D:3\n',
      [region('localhost')]: 'pouco',
      [region('26.1.2.3')]: 'muito mais explorado',
      [bookmarks('26_1_2_3')]: '[\n  {"version":1},\n  {"value":"picareta"}\n]',
      [bookmarks('localhost')]: '[\n  {"version":1},\n  {"value":"mesa"}\n]',
      [waypoints('outro.servidor')]: 'waypoint:Alheio:A:9\n'.replace('', ''),
      'xaero/minimap/Multiplayer_mc.alheio.net/dim%0/mw$999_1.txt': 'waypoint:Alheio:A:9\n'
    })
    await rm(join(dir, 'xaero/minimap/Multiplayer_outro.servidor'), { recursive: true })

    await unifyServerData([dir], SERVER)
    await unifyServerData([dir], SERVER)

    const merged = await read(dir, waypoints('localhost'))
    for (const name of ['Mine', 'Casa', 'Morte']) expect(merged.match(new RegExp(`waypoint:${name}:`, 'g'))).toHaveLength(1)
    expect(merged).toContain('sets:gui.xaero_default:base')
    expect(await read(dir, region('localhost'))).toBe('muito mais explorado')
    expect(await read(dir, bookmarks('localhost'))).toContain('picareta')
    expect(await read(dir, bookmarks('localhost'))).toContain('mesa')
    // The old folders left the game's list but are all kept, as is what was written over.
    expect(await readdir(join(dir, 'xaero/minimap'))).toEqual(['Multiplayer_localhost', 'Multiplayer_mc.alheio.net'])
    const kept = await readdir(join(dir, 'glub-glub-backup'), { recursive: true })
    expect(kept.filter((path) => path.endsWith(WORLD)).length).toBeGreaterThanOrEqual(3)
  })

  it('brings together what each launcher had, and what a copy between them set aside', async () => {
    const official = await game({ [bookmarks('localhost')]: '[{"value":"a"}]', [waypoints('localhost')]: 'waypoint:Oficial:O:1\n' })
    const prism = await game({ [waypoints('26.1.2.3')]: 'waypoint:Prism:P:2\n', [`glub-glub-backup/${waypoints('localhost')}`]: 'waypoint:Sumido:S:3\n' })

    await unifyServerData([official, prism], SERVER)

    for (const dir of [official, prism]) {
      const merged = await read(dir, waypoints('localhost'))
      for (const name of ['Oficial', 'Prism', 'Sumido']) expect(merged).toContain(name)
      expect(await read(dir, bookmarks('localhost'))).toContain('"a"')
    }
  })

  it('leaves a world folder alone, and redraws the piece of map it replaced', async () => {
    const cache = (address: string) => region(address).replace('0_0.zip', 'cache/1/0_0.xwmc')
    const world = `xaero/minimap/turma-teste/dim%0/${WORLD}`
    const dir = await game({ [bookmarks('localhost')]: '[]', [world]: 'waypoint:Teste:T:2\n', [region('localhost')]: 'a', [cache('localhost')]: 'velho', [region('26.1.2.3')]: 'maior', [waypoints('26.1.2.3')]: 'waypoint:A:A:1\n' })

    await unifyServerData([dir], SERVER)

    expect(await read(dir, world)).toContain('Teste')
    await expect(read(dir, cache('localhost'))).rejects.toThrow()
    expect(await read(dir, waypoints('localhost'))).not.toContain('Teste')
  })

  it('leaves a copy of the world on another server apart, and gives back what was taken from it', async () => {
    const other = 'host.alheia.net'
    const taken = 'glub-glub-backup/unified-1'
    const dir = await game({
      [bookmarks('localhost')]: '[]',
      [waypoints('localhost')]: 'waypoint:Servidor:G:1\n',
      [waypoints(other)]: 'waypoint:Novo:N:2\n',
      [region(other)]: 'novo',
      [`${taken}/${region(other)}`]: 'muito mais explorado',
      [`${taken}/${waypoints(other)}`]: 'waypoint:Antigo:A:3\n',
      [`${taken}/${region('26.1.2.3')}`]: 'do servidor'
    })

    await unifyServerData([dir], SERVER)
    await unifyServerData([dir], SERVER)

    expect(await read(dir, region(other))).toBe('muito mais explorado')
    expect(await read(dir, waypoints(other))).toBe('waypoint:Novo:N:2\nwaypoint:Antigo:A:3\n')
    expect(await read(dir, waypoints('localhost'))).toBe('waypoint:Servidor:G:1\n')
    expect(await readdir(join(dir, 'xaero/world-map'))).toEqual([`Multiplayer_${other}`])
    expect(await read(dir, `${taken}/returned/${region(other)}`)).toBe('muito mais explorado')

    // Explored there since: a second pass brings nothing old back.
    await writeFile(join(dir, waypoints(other)), 'waypoint:Novo:N:2\n')
    await unifyServerData([dir], SERVER)
    expect(await read(dir, waypoints(other))).toBe('waypoint:Novo:N:2\n')
  })

  it('touches nothing of a server that was never the group', async () => {
    const dir = await game({ [waypoints('mc.alheio.net')]: 'waypoint:Alheio:A:9\n' })
    await unifyServerData([dir], SERVER)
    expect(await readdir(dir)).toEqual(['xaero'])
    expect(await readdir(join(dir, 'xaero/minimap'))).toEqual(['Multiplayer_mc.alheio.net'])
  })
})
