import type { ModLoader } from '../../shared/contract'

export interface ModMetadata {
  provides: string[]
  requiresOnServer: string[]
  /** Everything mandatory, whichever side asks for it. */
  requires: string[]
  minecraftRange?: string
  title?: string
  isClientOnly: boolean
  /** Jars carried inside, when this file is the one that lists them. */
  embedded?: string[]
}

export const NO_METADATA: ModMetadata = { provides: [], requiresOnServer: [], requires: [], isClientOnly: false }

const FORGE_ENTRY = 'META-INF/mods.toml'
const NEOFORGE_ENTRY = 'META-INF/neoforge.mods.toml'
const FABRIC_ENTRY = 'fabric.mod.json'
const QUILT_ENTRY = 'quilt.mod.json'

/** Where each loader's mods say what they are, its own file first. Quilt also runs Fabric's, and NeoForge at first used Forge's. */
export const METADATA_ENTRIES: Record<ModLoader, string[]> = {
  neoforge: [NEOFORGE_ENTRY, FORGE_ENTRY],
  forge: [FORGE_ENTRY],
  quilt: [QUILT_ENTRY, FABRIC_ENTRY],
  fabric: [FABRIC_ENTRY]
}

const valueOf = (block: string, key: string): string | undefined =>
  new RegExp(`^\\s*${key}\\s*=\\s*["']?([\\w-]+)`, 'm').exec(block)?.[1]

/** Forge writes "mandatory" and NeoForge "type", which left out means the same as required. */
const isMandatory = (block: string): boolean => {
  const mandatory = valueOf(block, 'mandatory')
  return mandatory === undefined ? (valueOf(block, 'type') ?? 'required').toLowerCase() === 'required' : mandatory === 'true'
}

export function parseForgeMetadata(toml: string): ModMetadata {
  const blocks = toml.split(/^\s*(?=\[\[)/m)
  const provides = blocks.filter((block) => block.startsWith('[[mods]]')).flatMap((block) => valueOf(block, 'modId') ?? [])
  const dependencies = blocks.filter((block) => block.startsWith('[[dependencies.'))
  const mandatory = dependencies.filter(isMandatory)
  const idsOf = (chosen: string[]) => chosen.flatMap((block) => valueOf(block, 'modId') ?? [])
  const requiresOnServer = idsOf(mandatory.filter((block) => valueOf(block, 'side')?.toUpperCase() !== 'CLIENT'))
  const minecraft = mandatory.find((block) => valueOf(block, 'modId') === 'minecraft')
  const minecraftRange = minecraft && /^\s*versionRange\s*=\s*["']([^"']*)["']/m.exec(minecraft)?.[1]
  // The name ends at the quote that opened it, so an apostrophe inside stays.
  const title = blocks.filter((block) => block.startsWith('[[mods]]')).flatMap((block) => /^\s*displayName\s*=\s*(["'])(.+?)\1/m.exec(block)?.[2] ?? [])[0]
  return { title, provides, requiresOnServer, requires: idsOf(mandatory), minecraftRange, isClientOnly: valueOf(toml, 'clientSideOnly') === 'true' }
}

function parseLenient<T>(json: string): T | undefined {
  try {
    return JSON.parse(json) as T
  } catch (error) {
    // The loaders tolerate JSON this parser does not; such a mod is simply taken as declaring nothing.
    console.warn('Dados do mod ilegíveis', error)
    return undefined
  }
}

export function parseFabricMetadata(json: string): ModMetadata {
  const mod = parseLenient<{ id?: string; name?: string; provides?: string[]; environment?: string; depends?: Record<string, unknown>; jars?: { file?: string }[] }>(json)
  if (!mod) return NO_METADATA
  const provides = [...(mod.id ? [mod.id] : []), ...(mod.provides ?? [])]
  const depends = Object.keys(mod.depends ?? {})
  return {
    title: mod.name, provides, requiresOnServer: depends, requires: depends, isClientOnly: mod.environment === 'client',
    embedded: (mod.jars ?? []).flatMap(({ file }) => file ?? [])
  }
}

type QuiltReference = string | { id?: string; optional?: boolean }

export function parseQuiltMetadata(json: string): ModMetadata {
  const mod = parseLenient<{
    quilt_loader?: { id?: string; metadata?: { name?: string }; provides?: QuiltReference[]; depends?: QuiltReference[]; jars?: string[] }
    minecraft?: { environment?: string }
  }>(json)
  const own = mod?.quilt_loader
  if (!own) return NO_METADATA
  // An id may come after its group, as in "org.example:mod".
  const idsOf = (references: QuiltReference[] = []): string[] =>
    references.flatMap((reference) => (typeof reference === 'string' ? reference : reference.optional ? [] : (reference.id ?? []))).map((id) => id.split(':').pop()!)
  const depends = idsOf(own.depends)
  return {
    title: own.metadata?.name, provides: [...(own.id ? [own.id] : []), ...idsOf(own.provides)], requiresOnServer: depends, requires: depends,
    isClientOnly: mod.minecraft?.environment === 'client', embedded: own.jars ?? []
  }
}

const PARSERS: Record<string, (text: string) => ModMetadata> = {
  [NEOFORGE_ENTRY]: parseForgeMetadata,
  [FORGE_ENTRY]: parseForgeMetadata,
  [QUILT_ENTRY]: parseQuiltMetadata,
  [FABRIC_ENTRY]: parseFabricMetadata
}
const EVERY_ENTRY = Object.keys(PARSERS)

export interface FoundMetadata {
  entry: string
  metadata: ModMetadata
}

/** The first of these files the jar has. */
export async function findMetadata(read: (entry: string) => Promise<string>, entries: string[] = EVERY_ENTRY): Promise<FoundMetadata | undefined> {
  for (const entry of entries) {
    const text = await read(entry)
    if (text) return { entry, metadata: PARSERS[entry](text) }
  }
  return undefined
}
