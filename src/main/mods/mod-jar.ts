import { execFile } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { makeWorkFolder } from '../storage/work-folder'
import { basename, dirname, join } from 'node:path'
import { promisify } from 'node:util'
import type { ModLoader } from '../../shared/contract'
import { WINDOWS_TAR } from './pack-archive'
import { findMetadata, METADATA_ENTRIES, type FoundMetadata, type ModMetadata } from './mod-metadata'
import { jarEntryReader } from './server-mods'
import { isInVersionRange } from './version-range'

const execFileAsync = promisify(execFile)

const LAST_SHARED_GAME = '1.20.1'
const EMBEDDED_LIST_ENTRY = 'META-INF/jarjar/metadata.json'
// Ids the game and the loader provide by themselves.
const PLATFORM_IDS = new Set(['minecraft', 'forge', 'neoforge', 'java', 'fabricloader', 'fabric', 'quilt_loader', 'mixinextras'])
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

function embeddedPaths(list: string): string[] {
  if (!list) return []
  const { jars } = JSON.parse(list) as { jars?: { path?: string }[] }
  return (jars ?? []).flatMap((jar) => jar.path ?? [])
}

async function readEmbeddedIds(jarPath: string, loader: ModLoader, paths: string[]): Promise<string[]> {
  if (paths.length === 0) return []
  const workDir = await makeWorkFolder('jar')
  try {
    await execFileAsync(WINDOWS_TAR, ['-xf', jarPath, '-C', workDir, ...paths.map(asLiteralPattern)], { windowsHide: true })
    const nested = await Promise.all(paths.map((path) => readJar(join(workDir, path), loader)))
    return nested.flatMap((jar) => jar.providedIds)
  } finally {
    await rm(workDir, { recursive: true, force: true, maxRetries: CLEANUP_RETRIES })
  }
}

/** Forge's file says it is for Forge; NeoForge only ran those while it was still the same thing. */
const isForgeOnly = ({ entry, metadata }: FoundMetadata, loader: ModLoader): boolean =>
  loader === 'neoforge' && entry === METADATA_ENTRIES.forge[0] && metadata.requires.includes('forge') &&
  metadata.minecraftRange !== undefined && !isInVersionRange(LAST_SHARED_GAME, metadata.minecraftRange)

/** What the jar says about itself to this loader, without opening the libraries it carries. */
async function readHeader(jarPath: string, loader: ModLoader): Promise<ModMetadata | undefined> {
  const read = jarEntryReader(dirname(jarPath))
  const found = await findMetadata((entry) => read(basename(jarPath), entry), METADATA_ENTRIES[loader])
  return found && !isForgeOnly(found, loader) ? found.metadata : undefined
}

async function readJar(jarPath: string, loader: ModLoader): Promise<ModJar> {
  const parsed = await readHeader(jarPath, loader)
  // Fabric lists the jars it carries in its own metadata, Forge in a file of its own.
  const embedded = parsed?.embedded ?? embeddedPaths(await jarEntryReader(dirname(jarPath))(basename(jarPath), EMBEDDED_LIST_ENTRY))
  const modIds = parsed?.provides ?? []
  return {
    modIds,
    providedIds: [...modIds, ...(await readEmbeddedIds(jarPath, loader, embedded))],
    requires: (parsed?.requires ?? []).filter((id) => !PLATFORM_IDS.has(id)),
    minecraftRange: parsed?.minecraftRange,
    title: parsed?.title
  }
}

/** For offering a jar: undefined unless it is a mod of this loader. Reads one file and starts no program. */
export async function readModOffer(jarPath: string, loader: ModLoader): Promise<Pick<ModJar, 'minecraftRange' | 'title'> | undefined> {
  const parsed = await readHeader(jarPath, loader)
  return parsed && parsed.provides.length > 0 ? { minecraftRange: parsed.minecraftRange, title: parsed.title } : undefined
}

/** Only the jar itself is checked: a library carried inside may be written for either loader. */
export async function readModJar(jarPath: string, loader: ModLoader): Promise<ModJar> {
  const read = jarEntryReader(dirname(jarPath))
  const name = basename(jarPath)
  // Libraries carry no metadata at all and are fine; a mod of another loader is not.
  if (!(await readHeader(jarPath, loader)) && (await findMetadata((entry) => read(name, entry)))) throw new Error(otherLoaderMessage(name))
  return readJar(jarPath, loader)
}
