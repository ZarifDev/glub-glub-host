import { expect, it, vi } from 'vitest'
import { readLauncherHistory } from './launcher-history'
import { listLauncherShortcuts, openLauncher } from './launcher-service'
import { startPack } from './start-pack'
import { installedLauncherIcon, listInstalledLaunchers, openInstalledLauncher } from './windows-launchers'

vi.mock('electron', () => ({ app: { getPath: () => 'AppData' } }))
vi.mock('./launcher-history', { spy: true })
vi.mock('./start-pack', () => ({ startPack: vi.fn(async () => false) }))
vi.mock('./windows-launchers', () => ({
  installedLauncherIcon: vi.fn(),
  listInstalledLaunchers: vi.fn(),
  openInstalledLauncher: vi.fn()
}))

it('lists only installed launchers with the most recently used one first', async () => {
  const prism = { launcher: 'prism', executable: 'prismlauncher.exe' } as const
  const minecraft = { launcher: 'minecraft', executable: 'MinecraftLauncher.exe' } as const
  vi.mocked(listInstalledLaunchers).mockResolvedValue([prism, minecraft])
  vi.mocked(readLauncherHistory).mockResolvedValue({ prism: 1, minecraft: 2, curseforge: 3 })
  vi.mocked(installedLauncherIcon).mockImplementation(async ({ launcher }) => `data:image/png;base64,${launcher}`)

  await expect(listLauncherShortcuts()).resolves.toEqual([
    { launcher: 'minecraft', iconUrl: 'data:image/png;base64,minecraft' },
    { launcher: 'prism', iconUrl: 'data:image/png;base64,prism' }
  ])
  await openLauncher('prism', ['jogo'])
  expect(startPack).toHaveBeenCalledExactlyOnceWith(prism, ['jogo'])
  expect(openInstalledLauncher).toHaveBeenCalledExactlyOnceWith(prism)
  vi.mocked(startPack).mockResolvedValueOnce(true)
  await openLauncher('prism', ['jogo'])
  expect(openInstalledLauncher).toHaveBeenCalledTimes(1)
  await expect(openLauncher('curseforge', [])).rejects.toThrow('Launcher não encontrado')
})
