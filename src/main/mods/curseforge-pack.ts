import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ModLoader } from '../../shared/contract'
import { isModLoader } from '../../shared/mod-loaders'

const WIDGET_API = 'https://api.cfwidget.com/minecraft/modpacks/'
const ARCHIVE_CDN = 'https://mediafilez.forgecdn.net/files'
const MOD_MAVEN = 'https://www.cursemaven.com/curse/maven'
const FILE_ID_GROUP_SIZE = 1000
export const MANIFEST_FILE = 'manifest.json'
export const OVERRIDES_FOLDER = 'overrides'
const PACK_NOT_FOUND_MESSAGE = 'Modpack não encontrado no CurseForge'
const UNSUPPORTED_LOADER_MESSAGE = 'O pack usa um carregador desconhecido'
const INVALID_MANIFEST_MESSAGE = 'Lista do pack inválida'
const LOADER_VERSION_PATTERN = /^[\w.+-]+$/

export interface PackRelease {
  fileId: number
  fileName: string
}

export interface PackManifest {
  name?: string
  version?: string
  loader: ModLoader
  loaderVersion: string
  minecraftVersion: string
  mods: { projectId: number; fileId: number }[]
}

interface WidgetResponse {
  title?: string
  download?: { id: number; name: string }
}

export interface CurseForgePack {
  title: string
  latest: PackRelease
}

interface RawManifest {
  name?: string
  version?: string
  minecraft: { version: string; modLoaders: { id: string; primary?: boolean }[] }
  files: { projectID: number; fileID: number }[]
}

/** Undefined when CurseForge has no modpack under this name. */
export async function findCurseForgePack(slug: string, signal?: AbortSignal): Promise<CurseForgePack | undefined> {
  const response = await fetch(WIDGET_API + encodeURIComponent(slug), { signal })
  if (!response.ok) return undefined
  const { title, download } = (await response.json()) as WidgetResponse
  if (!title || !download) return undefined
  return { title, latest: { fileId: download.id, fileName: download.name } }
}

export async function findLatestRelease(slug: string, signal?: AbortSignal): Promise<PackRelease> {
  const pack = await findCurseForgePack(slug, signal)
  if (!pack) throw new Error(PACK_NOT_FOUND_MESSAGE)
  return pack.latest
}

export const packArchiveUrl = ({ fileId, fileName }: PackRelease): string =>
  `${ARCHIVE_CDN}/${Math.floor(fileId / FILE_ID_GROUP_SIZE)}/${fileId % FILE_ID_GROUP_SIZE}/${encodeURIComponent(fileName)}`

export const modDownloadUrl = (projectId: number, fileId: number): string =>
  `${MOD_MAVEN}/x-${projectId}/${fileId}/x-${projectId}-${fileId}.jar`

/** The jar's real name is not published, so the ids stand in for it. */
export const modFileName = (projectId: number, fileId: number): string => `curseforge-${projectId}-${fileId}.jar`

export function parseManifest(json: string): PackManifest {
  const raw = JSON.parse(json) as RawManifest
  const loaders = raw.minecraft.modLoaders
  const [loaderName, ...versionParts] = (loaders.find((loader) => loader.primary) ?? loaders[0])?.id.split('-') ?? []
  if (!loaderName || !isModLoader(loaderName)) throw new Error(UNSUPPORTED_LOADER_MESSAGE)
  // The first ones of NeoForge carry the game's version before their own.
  const loaderVersion = (versionParts[0] === raw.minecraft.version ? versionParts.slice(1) : versionParts).join('-')
  // The ids go into download addresses and the version into the installer's command, so nothing else may pass.
  const isValid = LOADER_VERSION_PATTERN.test(loaderVersion) && raw.files.every((file) => Number.isSafeInteger(file.projectID) && Number.isSafeInteger(file.fileID))
  if (!isValid) throw new Error(INVALID_MANIFEST_MESSAGE)
  return {
    name: raw.name,
    version: raw.version,
    loader: loaderName,
    loaderVersion,
    minecraftVersion: raw.minecraft.version,
    mods: raw.files.map((file) => ({ projectId: file.projectID, fileId: file.fileID }))
  }
}

export async function readManifest(extractedDir: string): Promise<PackManifest> {
  return parseManifest(await readFile(join(extractedDir, MANIFEST_FILE), 'utf8'))
}
