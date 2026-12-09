import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const VERSION = 'v2.6.4'
const ZIP_URL = `https://github.com/EasyTier/EasyTier/releases/download/${VERSION}/easytier-windows-x86_64-${VERSION}.zip`
const ZIP_SHA256 = '27af91e270e554709b048bd32327fefd2dfce5062ae1e8701af7550c6f525f84'
const ZIP_FOLDER = 'easytier-windows-x86_64'
// easytier-core loads Packet.dll at start even without a TUN device.
const KEPT_FILES = ['easytier-core.exe', 'easytier-cli.exe', 'Packet.dll']
const SOURCE_URL = `https://github.com/EasyTier/EasyTier/tree/${VERSION}`
// LGPL-3.0 is a set of permissions on top of GPL-3.0, so both texts go with the binaries.
const LICENSE_TEXTS = {
  'LICENSE-LGPL-3.0.txt': `https://raw.githubusercontent.com/EasyTier/EasyTier/${VERSION}/LICENSE`,
  'LICENSE-GPL-3.0.txt': 'https://www.gnu.org/licenses/gpl-3.0.txt'
}
const NOTICE = `EasyTier ${VERSION}, distribuído sem modificações sob a LGPL-3.0.\nCódigo-fonte: ${SOURCE_URL}\n`
const TARGET_DIR = join(import.meta.dirname, '..', 'resources', 'easytier')
// Windows' own tar reads zip files; the tar from Git for Windows does not.
const WINDOWS_TAR = join(process.env.SystemRoot ?? 'C:\Windows', 'System32', 'tar.exe')

async function download(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

async function downloadVerifiedZip(path) {
  const zip = await download(ZIP_URL)
  const sha256 = createHash('sha256').update(zip).digest('hex')
  if (sha256 !== ZIP_SHA256) throw new Error(`sha256 do EasyTier não confere: ${sha256}`)
  await writeFile(path, zip)
}

const workDir = await mkdtemp(join(tmpdir(), 'easytier-'))
try {
  const zipPath = join(workDir, 'easytier.zip')
  await downloadVerifiedZip(zipPath)
  await execFileAsync(WINDOWS_TAR, ['-xf', zipPath, '-C', workDir, ...KEPT_FILES.map((file) => `${ZIP_FOLDER}/${file}`)])
  await rm(TARGET_DIR, { recursive: true, force: true })
  await mkdir(TARGET_DIR, { recursive: true })
  for (const file of KEPT_FILES) await copyFile(join(workDir, ZIP_FOLDER, file), join(TARGET_DIR, file))
  for (const [file, url] of Object.entries(LICENSE_TEXTS)) await writeFile(join(TARGET_DIR, file), await download(url))
  await writeFile(join(TARGET_DIR, 'NOTICE.txt'), NOTICE)
  console.log(`EasyTier ${VERSION} em ${TARGET_DIR}`)
} finally {
  await rm(workDir, { recursive: true, force: true })
}
