import { cp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { ModPack } from '../../shared/contract'
import { getRuntimeDir } from '../app/app-paths'
import { MODS_FOLDER } from '../mods/pack-folders'
import { pathExists } from '../storage/stored-file'
import { downloadVerified, hashFile, type ProgressListener } from './download-file'

// e4mc gives the server a public address with no account and no open port. Only the server needs it.
const RELAY_MOD = {
  loader: 'forge',
  minecraftVersion: '1.20.1',
  fileName: 'e4mc-forge-6.2.3.jar',
  url: 'https://cdn.modrinth.com/data/qANg5Jrr/versions/VYizGDdc/e4mc-forge-6.2.3.jar',
  sha1: '64beea3eefd083e7b2b90e8c295cdd2071a40e84'
}
const RELAY_MOD_NAME = /^e4mc/i
export const RELAY_MOD_FILE = RELAY_MOD.fileName

export const canUseRelayMod = (pack: ModPack, minecraftVersion: string): boolean =>
  pack.loader === RELAY_MOD.loader && minecraftVersion === RELAY_MOD.minecraftVersion

export async function addRelayMod(
  pack: ModPack,
  minecraftVersion: string,
  serverDir: string,
  onProgress: ProgressListener,
  signal: AbortSignal
): Promise<void> {
  if (!canUseRelayMod(pack, minecraftVersion)) return
  // A pack that already brings it would load the mod twice.
  if (pack.files.some((file) => RELAY_MOD_NAME.test(file.name))) return
  const cached = join(getRuntimeDir(), RELAY_MOD.fileName)
  if ((await hashFile(cached, 'sha1')) !== RELAY_MOD.sha1) {
    await downloadVerified(RELAY_MOD.url, cached, { algorithm: 'sha1', digest: RELAY_MOD.sha1 }, onProgress, signal)
  }
  await cp(cached, join(serverDir, MODS_FOLDER, RELAY_MOD.fileName))
}

/** True when the server had the relay, now taken out: a spare route must never keep it from opening. */
export async function removeRelayMod(serverDir: string): Promise<boolean> {
  const added = join(serverDir, MODS_FOLDER, RELAY_MOD.fileName)
  if (!(await pathExists(added))) return false
  await rm(added)
  return true
}
