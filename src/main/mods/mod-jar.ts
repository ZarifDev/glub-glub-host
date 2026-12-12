import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { promisify } from 'node:util'
import type { ModLoader } from '../../shared/contract'
import { WINDOWS_TAR } from './pack-archive'
import { jarEntryReader, METADATA_ENTRIES, parseFabricMetadata, parseForgeMetadata, type ModMetadata } from './server-mods'

const execFileAsync = promisify(execFile)

const NEOFORGE_METADATA_ENTRY = 'META-INF/neoforge.mods.toml'
const EMBEDDED_LIST_ENTRY = 'META-INF/jarjar/metadata.json'
// Ids the game and the loader provide by themselves.
const PLATFORM_IDS = new Set(['minecraft', 'forge', 'java', 'fabricloader', 'fabric', 'mixinextras'])
// tar reads the names it is given as patterns, and jar names carry brackets.
const asLiteralPattern = (entry: string): string => entry.replace(/[[\]*?]/g, '\\$&')
// The antivirus still holds a jar it has just seen written.
const CLEANUP_RETRIES = 5
const otherLoaderMessage = (name: string): string => `${name} não é um mod deste tipo`

export interface ModJar {
  /** The mods this jar is. */
  modIds: string[]
  /** Also counts the libraries it carries inside. */
  providedIds: string[]
  requires: string[]
  minecraftRange?: string
  title?: string
}

const PARSERS: Record<ModLoader, (text: string) => ModMetadata> = { forge: parseForgeMetadata, fabric: parseFabricMetadata }

function embeddedPaths(list: string): string[] {
  if (!list) return []
  const { jars } = JSON.parse(list) as { jars?: { path?: string; file?: string }[] }
  return (jars ?? []).flatMap((jar) => jar.path ?? jar.file ?? [])
}

async function readEmbeddedIds(jarPath: string, loader: ModLoader, paths: string[]): Promise<string[]> {
  if (paths.length === 0) return []
  const workDir = await mkdtemp(join(tmpdir(), 'glub-glub-jar-'))
  try {
    await execFileAsync(WINDOWS_TAR, ['-xf', jarPath, '-C', workDir, ...paths.map(asLiteralPattern)], { windowsHide: true })
    const nested = await Promise.all(paths.map((path) => readJar(join(workDir, path), loader)))
    return nested.flatMap((jar) => jar.providedIds)
  } finally {
    await rm(workDir, { recursive: true, force: true, maxRetries: CLEANUP_RETRIES })
  }
}

/** What the jar says about itself, without opening the libraries it carries. */
async function readHeader(jarPath: string, loader: ModLoader) {
  const metadata = await jarEntryReader(dirname(jarPath))(basename(jarPath), METADATA_ENTRIES[loader])
  return { metadata, parsed: metadata ? PARSERS[loader](metadata) : undefined }
}

async function readJar(jarPath: string, loader: ModLoader): Promise<ModJar> {
  const { metadata, parsed } = await readHeader(jarPath, loader)
  // Fabric lists the jars it carries in its own metadata, Forge in a file of its own.
  const embeddedList = loader === 'fabric' ? metadata : await jarEntryReader(dirname(jarPath))(basename(jarPath), EMBEDDED_LIST_ENTRY)
  const modIds = parsed?.provides ?? []
  return {
    modIds,
    providedIds: [...modIds, ...(await readEmbeddedIds(jarPath, loader, embeddedPaths(embeddedList)))],
    requires: (parsed?.requires ?? []).filter((id) => !PLATFORM_IDS.has(id)),
    minecraftRange: parsed?.minecraftRange,
    title: parsed?.title
  }
}

/** For offering a jar: undefined unless it is a mod of this loader. Reads one file and starts no program. */
export async function readModOffer(jarPath: string, loader: ModLoader): Promise<Pick<ModJar, 'minecraftRange' | 'title'> | undefined> {
  const { parsed } = await readHeader(jarPath, loader)
  return parsed && parsed.provides.length > 0 ? { minecraftRange: parsed.minecraftRange, title: parsed.title } : undefined
}

/** Only the jar itself is checked: a library carried inside may be written for either loader. */
export async function readModJar(jarPath: string, loader: ModLoader): Promise<ModJar> {
  const read = jarEntryReader(dirname(jarPath))
  const name = basename(jarPath)
  const otherEntries = [METADATA_ENTRIES[loader === 'forge' ? 'fabric' : 'forge'], NEOFORGE_METADATA_ENTRY]
  // Libraries carry no metadata at all and are fine; a mod of another loader is not.
  if (!(await read(name, METADATA_ENTRIES[loader]))) {
    for (const entry of otherEntries) if (await read(name, entry)) throw new Error(otherLoaderMessage(name))
  }
  return readJar(jarPath, loader)
}
