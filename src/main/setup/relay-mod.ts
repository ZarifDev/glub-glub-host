import { cp, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { ModPack } from '../../shared/contract'
import { getRuntimeDir } from '../app/app-paths'
import { MODS_FOLDER } from '../mods/pack-folders'
import { pathExists } from '../storage/stored-file'
import { downloadVerified, hashFile, type ProgressListener } from './download-file'

interface RelayMod {
  fileName: string
  url: string
  sha1: string
}

// e4mc gives the server a public address with no account and no open port. Only the server needs it.
const RELAY_PROJECT_URL = 'https://api.modrinth.com/v2/project/qANg5Jrr/version'
/** Checked with the servers of today. For any other game the newest release made for it is asked for. */
const RELAY_MOD = {
  loader: 'forge',
  minecraftVersion: '1.20.1',
  fileName: 'e4mc-forge-6.2.3.jar',
  url: 'https://cdn.modrinth.com/data/qANg5Jrr/versions/VYizGDdc/e4mc-forge-6.2.3.jar',
  sha1: '64beea3eefd083e7b2b90e8c295cdd2071a40e84'
}
const LOOKUP_TIMEOUT_MS = 10_000
const RELAY_MOD_NAME = /^e4mc/i
const RELAY_FILE_NAME = /^e4mc[\w.+-]*\.jar$/i
// Apart, so the ones this app added are told from one a pack brings.
const RELAY_FOLDER = 'relay'
const relayDir = (): string => join(getRuntimeDir(), RELAY_FOLDER)
export const RELAY_MOD_FILE = RELAY_MOD.fileName

export const canUseRelayMod = (pack: ModPack, minecraftVersion: string): boolean =>
  pack.loader === RELAY_MOD.loader && minecraftVersion === RELAY_MOD.minecraftVersion

async function findRelayMod(loader: string, minecraftVersion: string, signal: AbortSignal): Promise<RelayMod | undefined> {
  const query = `loaders=${encodeURIComponent(JSON.stringify([loader]))}&game_versions=${encodeURIComponent(JSON.stringify([minecraftVersion]))}`
  const response = await fetch(`${RELAY_PROJECT_URL}?${query}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(LOOKUP_TIMEOUT_MS)]) })
  if (!response.ok) throw new Error(`Modrinth respondeu ${response.status}`)
  const [newest] = (await response.json()) as { files: { filename: string; url: string; primary?: boolean; hashes: { sha1: string } }[] }[]
  const file = newest?.files.find(({ primary }) => primary) ?? newest?.files[0]
  return file && RELAY_FILE_NAME.test(file.filename) ? { fileName: file.filename, url: file.url, sha1: file.hashes.sha1 } : undefined
}

export async function addRelayMod(
  pack: ModPack,
  minecraftVersion: string,
  serverDir: string,
  onProgress: ProgressListener,
  signal: AbortSignal
): Promise<void> {
  // A pack that already brings it would load the mod twice.
  if (pack.files.some((file) => RELAY_MOD_NAME.test(file.name))) return
  const isKnown = canUseRelayMod(pack, minecraftVersion)
  const relay = isKnown ? RELAY_MOD : await findRelayMod(pack.loader, minecraftVersion, signal)
  if (!relay) return
  const cached = join(isKnown ? getRuntimeDir() : relayDir(), relay.fileName)
  if ((await hashFile(cached, 'sha1')) !== relay.sha1) {
    await downloadVerified(relay.url, cached, { algorithm: 'sha1', digest: relay.sha1 }, onProgress, signal)
  }
  await cp(cached, join(serverDir, MODS_FOLDER, relay.fileName))
}

/** True when the server had the relay, now taken out: a spare route must never keep it from opening. */
export async function removeRelayMod(serverDir: string): Promise<boolean> {
  let hadRelay = false
  for (const name of [RELAY_MOD.fileName, ...(await readdir(relayDir()).catch(() => []))]) {
    const added = join(serverDir, MODS_FOLDER, name)
    if (!(await pathExists(added))) continue
    await rm(added)
    hadRelay = true
  }
  return hadRelay
}
