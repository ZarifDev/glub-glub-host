import { join } from 'node:path'
import { hashFile } from '../setup/download-file'
import { readJsonIfExists } from '../storage/stored-file'

const UNSAFE_PROFILE_MESSAGE = 'Instalador do Forge inválido'

export interface ForgeProfile {
  data?: Record<string, { client?: string; server?: string }>
}

/** Where the installer puts what it generates, from its `[group:artifact:build:classifier]`. */
export function generatedJarPath(root: string, coordinate: string): string | undefined {
  const parts = /^\[([\w.-]+):([\w.-]+):([\w.+-]+):([\w.-]+)\]$/.exec(coordinate)
  if (!parts) return undefined
  const [, group, artifact, build, classifier] = parts
  const folders = [...group.split('.'), artifact, build]
  if (folders.some((name) => !name || /^\.+$/.test(name))) throw new Error(UNSAFE_PROFILE_MESSAGE)
  return join(root, 'libraries', ...folders, [artifact, build, classifier].join('-') + '.jar')
}

// Forge declares the generated jars and their checksums in install_profile.json.
// Some older installers have no checksums. For those, only check the version file.
export async function forgeClientReady(root: string, id: string, profile?: ForgeProfile): Promise<boolean> {
  const version = await readJsonIfExists<{ id?: string; mainClass?: string }>(join(root, 'versions', id, id + '.json')).catch(() => undefined)
  if (version?.id !== id || !version.mainClass) return false
  const data = profile?.data ?? {}
  for (const [key, item] of Object.entries(data)) {
    if (!key.endsWith('_SHA')) continue
    const expected = item?.client?.replace(/^'|'$/g, '')
    const coordinate = data[key.slice(0, -4)]?.client
    if (!expected || !/^[a-f0-9]{40}$/i.test(expected) || !coordinate) continue
    const jar = generatedJarPath(root, coordinate)
    if (!jar) continue
    if ((await hashFile(jar, 'sha1')) !== expected.toLowerCase()) return false
  }
  return true
}
