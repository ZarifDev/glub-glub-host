import { describe, expect, it, vi } from 'vitest'
import { findInstallerUrl } from './radmin-installer'

vi.mock('electron', () => ({ shell: {} }))

describe('findInstallerUrl', () => {
  it('reads the installer link from the page', () => {
    const html = '<a href="https://download.radmin-vpn.com/download/files/Radmin_VPN_2.1.4952.2.exe">Baixar</a>'
    expect(findInstallerUrl(html)).toBe('https://download.radmin-vpn.com/download/files/Radmin_VPN_2.1.4952.2.exe')
  })

  it('ignores links from other hosts', () => {
    expect(findInstallerUrl('<a href="https://example.com/download/files/Radmin_VPN_2.1.exe">')).toBeUndefined()
  })
})
