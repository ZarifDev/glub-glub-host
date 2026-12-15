import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { downloadAndRunRadminInstaller, findInstallerUrl } from './radmin-installer'

const openPath = vi.hoisted(() => vi.fn())
vi.mock('electron', () => ({ shell: { openPath } }))
vi.mock('../storage/work-folder', async (importOriginal) => {
  const work = await importOriginal<typeof import('../storage/work-folder')>()
  return { ...work, makeWorkFolder: (kind: string) => work.makeWorkFolder(kind, root) }
})

let root: string

it('discards failed installers and leaves a launched one available', async () => {
  root = await mkdtemp(join(tmpdir(), 'radmin-test-'))
  const url = 'https://download.radmin-vpn.com/download/files/Radmin_VPN_2.1.exe'
  vi.stubGlobal('fetch', async (address: string) => new Response(address === url ? 'test' : url))
  try {
    openPath.mockResolvedValueOnce('refused').mockResolvedValueOnce('')
    await expect(downloadAndRunRadminInstaller()).rejects.toThrow('refused')
    expect(await readdir(root)).toEqual([])
    await downloadAndRunRadminInstaller()
    expect(await readdir(root)).toHaveLength(1)
    let folder = ''
    openPath.mockImplementationOnce(async (installer: string) => {
      folder = dirname(installer)
      await writeFile(join(folder, 'unrelated'), 'keep')
      return 'refused'
    })
    await expect(downloadAndRunRadminInstaller()).rejects.toThrow('refused')
    expect(await readdir(folder)).toEqual(['unrelated'])
  } finally {
    vi.unstubAllGlobals()
    await rm(root, { recursive: true, force: true })
  }
})

describe('findInstallerUrl', () => {
  it('reads the installer link from the page', () => {
    const html = '<a href="https://download.radmin-vpn.com/download/files/Radmin_VPN_2.1.4952.2.exe">Baixar</a>'
    expect(findInstallerUrl(html)).toBe('https://download.radmin-vpn.com/download/files/Radmin_VPN_2.1.4952.2.exe')
  })

  it('ignores links from other hosts', () => {
    expect(findInstallerUrl('<a href="https://example.com/download/files/Radmin_VPN_2.1.exe">')).toBeUndefined()
  })
})
