import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { ModFile } from '../../shared/contract'
import { runConcurrently } from '../storage/run-concurrently'
import { WINDOWS_TAR } from './pack-archive'

const execFileAsync = promisify(execFile)

const FORGE_METADATA = 'META-INF/mods.toml'
const FABRIC_METADATA = 'fabric.mod.json'
const EVERY_CLASS = '*.class'
// A network channel or new game content has to exist on both ends, whatever the mod's page says about it.
const SHARED_WITH_SERVER =
  /net\/minecraftforge\/(network\/(NetworkRegistry|simple\/SimpleChannel)|registries\/(DeferredRegister|RegisterEvent))|net\/fabricmc\/fabric\/api\/networking|dev\/architectury\/networking/

/** The text of a file inside a mod's jar, empty when the jar has none. */
export type ReadJarEntry = (jar: string, entry: string) => Promise<string>

export interface ModMetadata {
  provides: string[]
  requiresOnServer: string[]
  isClientOnly: boolean
}

const NO_METADATA: ModMetadata = { provides: [], requiresOnServer: [], isClientOnly: false }

const valueOf = (block: string, key: string): string | undefined =>
  new RegExp(`^\\s*${key}\\s*=\\s*["']?([\\w-]+)`, 'm').exec(block)?.[1]

export function parseForgeMetadata(toml: string): ModMetadata {
  const blocks = toml.split(/^\s*(?=\[\[)/m)
  const provides = blocks.filter((block) => block.startsWith('[[mods]]')).flatMap((block) => valueOf(block, 'modId') ?? [])
  const requiresOnServer = blocks
    .filter((block) => block.startsWith('[[dependencies.'))
    .filter((block) => valueOf(block, 'mandatory') === 'true' && valueOf(block, 'side')?.toUpperCase() !== 'CLIENT')
    .flatMap((block) => valueOf(block, 'modId') ?? [])
  return { provides, requiresOnServer, isClientOnly: valueOf(toml, 'clientSideOnly') === 'true' }
}

export function parseFabricMetadata(json: string): ModMetadata {
  let mod: { id?: string; provides?: string[]; environment?: string; depends?: Record<string, unknown> }
  try {
    mod = JSON.parse(json)
  } catch (error) {
    // Fabric tolerates JSON this parser does not; such a mod is simply taken as declaring nothing.
    console.warn('Dados do mod ilegíveis', error)
    return NO_METADATA
  }
  const provides = [...(mod.id ? [mod.id] : []), ...(mod.provides ?? [])]
  return { provides, requiresOnServer: Object.keys(mod.depends ?? {}), isClientOnly: mod.environment === 'client' }
}

export const jarEntryReader =
  (modsDir: string): ReadJarEntry =>
  async (jar, entry) => {
    try {
      const options = { windowsHide: true, maxBuffer: Infinity }
      return (await execFileAsync(WINDOWS_TAR, ['-xOf', join(modsDir, jar), entry], options)).stdout
    } catch (error) {
      // tar answers with an exit code when the jar has no such file.
      if (typeof (error as { code?: unknown }).code === 'number') return ''
      throw error
    }
  }

async function readMetadata(jar: string, read: ReadJarEntry): Promise<ModMetadata> {
  const toml = await read(jar, FORGE_METADATA)
  if (toml) return parseForgeMetadata(toml)
  const json = await read(jar, FABRIC_METADATA)
  return json ? parseFabricMetadata(json) : NO_METADATA
}

/**
 * Every mod but the ones that only change a player's screen. A mod listed that way still goes when its code
 * talks to the server, or players are refused at the door, and when a mod the server loads demands it. A mod
 * that already crashed this server stays out whatever asks for it.
 */
export async function pickServerMods(files: ModFile[], read: ReadJarEntry, rejected: string[]): Promise<string[]> {
  const metadata = new Map<string, ModMetadata>()
  const shared = new Set<string>()
  const collect = async (file: ModFile) => {
    metadata.set(file.name, await readMetadata(file.name, read))
    if (file.isClientOnly && SHARED_WITH_SERVER.test(await read(file.name, EVERY_CLASS))) shared.add(file.name)
  }
  await runConcurrently(files, collect, new AbortController().signal)
  const allowed = files.filter((file) => !rejected.includes(file.name))
  const isForServer = (file: ModFile) => !metadata.get(file.name)!.isClientOnly && (!file.isClientOnly || shared.has(file.name))
  const chosen = new Set(allowed.filter(isForServer).map((file) => file.name))
  // A set grows while it is walked, so what a pulled-in mod requires is followed too.
  for (const name of chosen) {
    for (const required of metadata.get(name)!.requiresOnServer) {
      const provider = allowed.find((file) => metadata.get(file.name)!.provides.includes(required))
      if (provider) chosen.add(provider.name)
    }
  }
  return [...chosen]
}
