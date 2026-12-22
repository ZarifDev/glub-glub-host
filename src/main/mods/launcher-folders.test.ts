import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { saveLauncherProfile } from './launcher-profile'
import { listLauncherModFolders } from './local-mod-finder'

describe('listLauncherModFolders', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('knows each launcher default place and the folders set in the profiles', async () => {
    const home = await mkdtemp(join(tmpdir(), 'home-'))
    const appData = join(home, 'AppData', 'Roaming')
    vi.stubEnv('APPDATA', appData)
    vi.stubEnv('USERPROFILE', home)
    vi.stubEnv('HOME', home)
    const instances = [
      join(home, 'curseforge', 'minecraft', 'Instances', 'a'),
      join(appData, 'ModrinthApp', 'profiles', 'b'),
      join(appData, 'ATLauncher', 'instances', 'c'),
      join(appData, '.minecraft', 'versions', 'd'),
      join(appData, 'PrismLauncher', 'instances', 'e')
    ]
    for (const folder of instances) await mkdir(folder, { recursive: true })
    const custom = join(home, 'meu jogo')
    const customStore = join(home, 'outro jogo')
    await writeFile(join(appData, '.minecraft', 'launcher_profiles.json'), JSON.stringify({ profiles: { x: { gameDir: custom } } }))
    await writeFile(join(appData, '.minecraft', 'launcher_profiles_microsoft_store.json'), JSON.stringify({ profiles: { y: { gameDir: customStore } } }))

    const folders = await listLauncherModFolders()
    for (const folder of [...instances.slice(0, 4), join(instances[4], 'minecraft'), custom, customStore]) expect(folders).toContain(join(folder, 'mods'))
    await rm(home, { recursive: true })
  })
})

it.each(['launcher_profiles.json', 'launcher_profiles_microsoft_store.json'])('updates only the group in %s', async file => {
  const root = await mkdtemp(join(tmpdir(), 'launcher-'))
  try {
    const path = join(root, file)
    const personal = { name: 'Meu perfil', lastVersionId: 'latest-release' }
    await writeFile(path, JSON.stringify({ profiles: { personal, group: { javaArgs: '-Xmx5G' } } }))
    const gameDir = join(root, 'Meus jogos', 'Servidor')
    await saveLauncherProfile(root, { key: 'group', name: 'Servidor', gameDir, lastVersionId: '1.20.1-forge-47.4.20', javaArgs: '' })
    const { profiles } = JSON.parse(await readFile(path, 'utf8'))
    expect(profiles.personal).toEqual(personal)
    expect(profiles.group).toMatchObject({ gameDir, lastVersionId: '1.20.1-forge-47.4.20', javaArgs: '-Xmx5G' })
  } finally {
    await rm(root, { recursive: true })
  }
})
