import { shell } from 'electron'
import { rm, rmdir, writeFile } from 'node:fs/promises'
import { makeWorkFolder, WORK_MARKER } from '../storage/work-folder'
import { join } from 'node:path'

const RADMIN_DOWNLOAD_PAGE = 'https://www.radmin-vpn.com/br/'
const INSTALLER_URL_PATTERN = /https:\/\/download\.radmin-vpn\.com\/download\/files\/Radmin_VPN_[\d.]+\.exe/
const PAGE_TIMEOUT_MS = 15_000
const DOWNLOAD_TIMEOUT_MS = 600_000
const NO_INSTALLER_MESSAGE = 'Instalador do Radmin não encontrado'
const DOWNLOAD_FAILED_MESSAGE = 'Falha ao baixar o Radmin'

/** The file name carries the version, so the current link is read from the page. */
export const findInstallerUrl = (pageHtml: string): string | undefined => pageHtml.match(INSTALLER_URL_PATTERN)?.[0]

async function requireInstallerUrl(): Promise<string> {
  const page = await fetch(RADMIN_DOWNLOAD_PAGE, { signal: AbortSignal.timeout(PAGE_TIMEOUT_MS) })
  const url = findInstallerUrl(await page.text())
  if (!url) throw new Error(NO_INSTALLER_MESSAGE)
  return url
}

export async function downloadAndRunRadminInstaller(): Promise<void> {
  const url = await requireInstallerUrl()
  const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) })
  if (!response.ok) throw new Error(DOWNLOAD_FAILED_MESSAGE)
  const folder = await makeWorkFolder('radmin')
  const installerPath = join(folder, url.slice(url.lastIndexOf('/') + 1))
  try {
    await writeFile(installerPath, Buffer.from(await response.arrayBuffer()))
    // openPath returns before the installer exits. Only a failed launch is safe to discard here.
    const failure = await shell.openPath(installerPath)
    if (failure) throw new Error(failure)
  } catch (error) {
    try {
      await rm(installerPath, { force: true })
      await rm(join(folder, WORK_MARKER), { force: true })
      await rmdir(folder)
    } catch (failure) {
      console.warn('Pasta do instalador do Radmin mantida', failure)
    }
    throw error
  }
}
