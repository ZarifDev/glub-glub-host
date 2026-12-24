import { setImmediate } from 'node:timers/promises'
import { expect, it, vi } from 'vitest'
import { readKnownLaunchers, saveKnownLaunchers } from './known-launchers'
import { readLauncherHistory } from './launcher-history'
import { listLauncherShortcuts, openLauncher } from './launcher-service'
import { startPack } from './start-pack'
import { installedLauncherIcon, listInstalledLaunchers, openInstalledLauncher, type InstalledLauncher } from './windows-launchers'

vi.mock('electron', () => ({ app: { getPath: () => 'AppData' } }))
vi.mock('./launcher-history', { spy: true })
vi.mock('./known-launchers', () => ({ readKnownLaunchers: vi.fn(async () => undefined), saveKnownLaunchers: vi.fn(async () => undefined) }))
vi.mock('./start-pack', () => ({ startPack: vi.fn(async () => false) }))
vi.mock('./windows-launchers', () => ({
  installedLauncherIcon: vi.fn(),
  listInstalledLaunchers: vi.fn(),
  openInstalledLauncher: vi.fn()
}))

it('answers at once with the ones of last time, and with the ones found after that', async () => {
  const known = [{ launcher: 'curseforge' as const }]
  vi.mocked(readKnownLaunchers).mockResolvedValueOnce(known)
  vi.mocked(installedLauncherIcon).mockResolvedValue(undefined)
  let finish = (_found: InstalledLauncher[]): void => undefined
  vi.mocked(listInstalledLaunchers).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
  await expect(listLauncherShortcuts()).resolves.toEqual(known)
  finish([{ launcher: 'prism' }])
  await expect.poll(() => vi.mocked(saveKnownLaunchers).mock.lastCall?.[0]).toEqual([{ launcher: 'prism', iconUrl: undefined }])
  await expect(listLauncherShortcuts()).resolves.toEqual([{ launcher: 'prism', iconUrl: undefined }])
  // One that is not there any more makes the PC be looked at again.
  await expect(openLauncher('curseforge', [])).rejects.toThrow('Launcher não encontrado')
})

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

it('opens at once with a launcher already known, however long ago the PC was looked at', async () => {
  vi.mocked(startPack).mockResolvedValue(true)
  vi.mocked(listInstalledLaunchers).mockResolvedValueOnce([{ launcher: 'prism' }])
  await openLauncher('prism', [])
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 60 * 60_000 })
  let finish = (_found: InstalledLauncher[]): void => undefined
  vi.mocked(listInstalledLaunchers).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
  await openLauncher('prism', [])
  finish([{ launcher: 'curseforge' }])
  await setImmediate()
  await openLauncher('curseforge', [])
  vi.useRealTimers()
})
