import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => 'user-data' } }))

const { EASYTIER_ARCHIVE_URL, easyTierDirIn, easyTierPathsIn } = await import('./easytier-runtime')

describe('easytier-runtime', () => {
  it('keeps the core and the CLI next to each other in a versioned folder', () => {
    const dir = easyTierDirIn(join('runtime'))
    expect(dir).toBe(join('runtime', 'easytier-2.6.4'))
    expect(easyTierPathsIn(dir)).toEqual({
      core: join(dir, 'easytier-core.exe'),
      cli: join(dir, 'easytier-cli.exe')
    })
  })

  it('downloads the official release of the same version', () => {
    expect(EASYTIER_ARCHIVE_URL).toBe(
      'https://github.com/EasyTier/EasyTier/releases/download/v2.6.4/easytier-windows-x86_64-v2.6.4.zip'
    )
  })
})
