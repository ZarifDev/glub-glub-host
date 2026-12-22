import { readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pathExists, readJsonIfExists } from '../storage/stored-file'
import { CURSEFORGE_PROFILE_FILE } from './curseforge-instance'
import { findCurseForgePack, type PackRelease } from './curseforge-pack'
import { findGameFolder } from './game-folder'

interface Manifest {
  name?: string
  version?: string
}

export interface InstalledModpack {
  name: string
  slug: string
  version: string
}

export interface NewerRelease {
  slug: string
  release: PackRelease
}

const slugOf = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/** Which pack the launcher installed here: Prism keeps the manifest beside the game folder, CurseForge inside its own record. */
export async function readInstalledModpack(pickedFolder: string): Promise<InstalledModpack | undefined> {
  const gameDir = await findGameFolder(pickedFolder)
  const manifest =
    (await readJsonIfExists<Manifest>(join(dirname(gameDir), 'flame', 'manifest.json'))) ??
    (await readJsonIfExists<{ manifest?: Manifest }>(join(gameDir, CURSEFORGE_PROFILE_FILE)))?.manifest
  if (!manifest?.name || !manifest.version) return undefined
  return { name: manifest.name, slug: slugOf(manifest.name), version: manifest.version }
}

export const packTitle = ({ name, version }: InstalledModpack): string => `${name} ${version}`

/** Matched whole, so version 6.6.1 is not taken for 6.6.10. */
export const isSameVersion = (releaseName: string, version: string): boolean =>
  new RegExp(`(^|[^\\d.])${version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\d.]|\\.[a-z])`, 'i').test(releaseName)

// A folder this close to the group's list is the one it was published from, or its twin.
const SAME_PACK_SHARE = 0.8

/** The launcher instance on this PC holding the group's mods, for a group that never recorded where they came from. */
export async function findPackFolder(modNames: string[], modsFolders: string[]): Promise<{ folder: string; pack: InstalledModpack } | undefined> {
  const wanted = new Set(modNames)
  if (wanted.size === 0) return undefined
  for (const modsFolder of modsFolders) {
    if (!(await pathExists(modsFolder))) continue
    const shared = (await readdir(modsFolder)).filter((name) => wanted.has(name)).length
    if (shared < wanted.size * SAME_PACK_SHARE) continue
    const folder = dirname(modsFolder)
    const pack = await readInstalledModpack(folder)
    if (pack) return { folder, pack }
  }
  return undefined
}

/** The pack's latest release when it is not the one installed. Undefined too when the page cannot be told apart by name. */
export async function findNewerRelease(pickedFolder: string): Promise<NewerRelease | undefined> {
  const installed = await readInstalledModpack(pickedFolder)
  if (!installed) return undefined
  const pack = await findCurseForgePack(installed.slug)
  if (!pack || slugOf(pack.title) !== installed.slug) return undefined
  return isSameVersion(pack.latest.fileName, installed.version) ? undefined : { slug: installed.slug, release: pack.latest }
}
