import { beforeEach, expect, it, vi } from 'vitest'

const { openPath, getFileIcon } = vi.hoisted(() => ({ openPath: vi.fn(), getFileIcon: vi.fn() }))
vi.mock('electron', () => ({ shell: { openPath }, app: { getFileIcon }, nativeImage: {} }))

import { installedLauncherIcon, openInstalledLauncher } from './windows-launchers'

beforeEach(() => {
  openPath.mockReset()
  getFileIcon.mockReset()
})

it('opens the installed shortcut so CurseForge keeps its original Windows launch arguments', async () => {
  openPath.mockResolvedValue('')
  const shortcut = 'C:\\Apps\\CurseForge.lnk'
  await openInstalledLauncher({ launcher: 'curseforge', shortcut, executable: 'C:\\Apps\\CurseForge.exe' })
  expect(openPath).toHaveBeenCalledExactlyOnceWith(shortcut)
})

it('uses the launcher executable when its shortcut fails', async () => {
  openPath.mockResolvedValueOnce('Atalho inválido').mockResolvedValueOnce('')
  const executable = 'C:\\Apps\\prismlauncher.exe'
  await openInstalledLauncher({ launcher: 'prism', shortcut: 'C:\\Apps\\Prism Launcher.lnk', executable })
  expect(openPath).toHaveBeenLastCalledWith(executable)
})

it('returns the Windows icon for the detected installation', async () => {
  const executable = 'C:\\Apps\\MinecraftLauncher.exe'
  getFileIcon.mockResolvedValue({ isEmpty: () => false, toDataURL: () => 'data:image/png;base64,icon' })
  await expect(installedLauncherIcon({ launcher: 'minecraft', executable })).resolves.toBe('data:image/png;base64,icon')
  expect(getFileIcon).toHaveBeenCalledExactlyOnceWith(executable, { size: 'normal' })
})
