import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { ModFile } from '../../shared/contract'
import { runConcurrently } from '../storage/run-concurrently'
import { findMetadata, NO_METADATA, type ModMetadata } from './mod-metadata'
import { WINDOWS_TAR } from './pack-archive'
import { readZipEntry } from './zip-entry'

const execFileAsync = promisify(execFile)

const EVERY_CLASS = '*.class'
// A network channel or new game content has to exist on both ends, whatever the mod's page says about it.
const SHARED_WITH_SERVER =
  /net\/minecraftforge\/(network\/(NetworkRegistry|simple\/SimpleChannel)|registries\/(DeferredRegister|RegisterEvent))|net\/neoforged\/neoforge\/(network\/(event|registration)|registries\/(DeferredRegister|RegisterEvent))|org\/quiltmc\/qsl\/networking|net\/fabricmc\/fabric\/api\/networking|dev\/architectury\/networking/

/** The text of a file inside a mod's jar, empty when the jar has none. */
export type ReadJarEntry = (jar: string, entry: string) => Promise<string>

export const jarEntryReader =
  (modsDir: string): ReadJarEntry =>
  async (jar, entry) => {
    // Only tar takes a pattern; a single file is read without starting it.
    if (!entry.includes('*')) {
      const text = await readZipEntry(join(modsDir, jar), entry)
      if (text !== undefined) return text
    }
    try {
      const options = { windowsHide: true, maxBuffer: Infinity }
      return (await execFileAsync(WINDOWS_TAR, ['-xOf', join(modsDir, jar), entry], options)).stdout
    } catch (error) {
      // tar answers with an exit code when the jar has no such file.
      if (typeof (error as { code?: unknown }).code === 'number') return ''
      throw error
    }
  }

export const readMetadata = async (jar: string, read: ReadJarEntry): Promise<ModMetadata> =>
  (await findMetadata((entry) => read(jar, entry)))?.metadata ?? NO_METADATA

/**
 * Every mod but the ones that only change a player's screen. A mod listed that way still goes when its code
 * talks to the server, or players are refused at the door, and when a mod the server loads demands it. A mod
 * that already crashed this server, or that the owner kept to the game, stays out whatever asks for it.
 */
export async function pickServerMods(files: ModFile[], read: ReadJarEntry, rejected: string[]): Promise<string[]> {
  const metadata = new Map<string, ModMetadata>()
  const shared = new Set<string>()
  const collect = async (file: ModFile) => {
    metadata.set(file.name, await readMetadata(file.name, read))
    if (file.isClientOnly && SHARED_WITH_SERVER.test(await read(file.name, EVERY_CLASS))) shared.add(file.name)
  }
  await runConcurrently(files, collect, new AbortController().signal)
  const allowed = files.filter((file) => !file.isGameOnly && !rejected.includes(file.name))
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
