import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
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
    await writeFile(join(appData, '.minecraft', 'launcher_profiles.json'), JSON.stringify({ profiles: { x: { gameDir: custom } } }))

    const folders = await listLauncherModFolders()
    for (const folder of [...instances.slice(0, 4), join(instances[4], 'minecraft'), custom]) expect(folders).toContain(join(folder, 'mods'))
    await rm(home, { recursive: true })
  })
})
