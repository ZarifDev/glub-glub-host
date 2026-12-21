import { rm, stat } from 'node:fs/promises'
import { makeWorkFolder } from '../storage/work-folder'
import { basename, dirname, join } from 'node:path'
import type { ModFile, ModLoader, ModPack, WorldRepo } from '../../shared/contract'
import type { GitHubCredentials } from '../github/client'
import { openReleaseStore } from '../github/release-assets'
import { downloadVerified, hashFile } from '../setup/download-file'
import { runConcurrently } from '../storage/run-concurrently'
import { readFileIfExists } from '../storage/stored-file'
import { requestFor } from './install-mods'
import { createLocalModFinder, listLauncherModFolders, type FindLocalMod } from './local-mod-finder'
import { readModJar, type ModJar } from './mod-jar'
import { latestLoaderVersion } from './mod-loader'
import { findModSources, findNewerFiles, findRequiredFiles, type ModrinthFile } from './modrinth'
import { MODS_RELEASE_TAG } from './publish-mods'
import { jarEntryReader, METADATA_ENTRIES } from './server-mods'
import { isInVersionRange } from './version-range'

const wrongVersionMessage = (name: string, minecraftVersion: string): string => `${name} não é para o Minecraft ${minecraftVersion}`
const missingMessage = (name: string, ids: string[]): string => `Falta ${ids.join(', ')}: adicione junto de ${name}`
const duplicateMessage = (name: string): string => `O grupo já tem o mod de ${name}`
const neededMessage = (name: string): string => `${name} precisa dele: tire primeiro`
const NAME_PREFIX_LENGTH = 8

export interface ModGroup {
  signal?: AbortSignal
  repo: WorldRepo
  credentials: GitHubCredentials
  installedModsDir: string
  minecraftVersion: string
}

export interface ListedMod {
  file: ModFile
  jar: ModJar
}

/** Two files under one name would overwrite each other. */
export function withFreeName(file: ModFile, taken: ModFile[]): ModFile {
  const isTaken = taken.some((other) => other.name.toLowerCase() === file.name.toLowerCase())
  return isTaken ? { ...file, name: `${file.sha1.slice(0, NAME_PREFIX_LENGTH)}-${file.name}` } : file
}

const sharesId = (first: ModJar, second: ModJar): boolean => first.modIds.some((id) => second.modIds.includes(id))

/** The pack wins over an added mod it brings itself, and a later added mod over an earlier one of the same id. */
export function keepNeeded(packed: ListedMod[], added: ListedMod[]): ListedMod[] {
  return added.filter(
    (mod, index) =>
      !packed.some((other) => other.file.sha1 === mod.file.sha1 || sharesId(other.jar, mod.jar)) &&
      !added.slice(index + 1).some((later) => later.file.sha1 === mod.file.sha1 || sharesId(later.jar, mod.jar))
  )
}

export function missingIds(packed: ListedMod[], added: ListedMod[]): string[] {
  const provided = new Set([...packed, ...added].flatMap(({ jar }) => jar.providedIds))
  return [...new Set(added.flatMap(({ jar }) => jar.requires.filter((id) => !provided.has(id))))]
}

/** A library pulled in for a mod leaves with it: only what the picked mods still reach stays. */
export function dropUnusedDependencies(added: ListedMod[]): ListedMod[] {
  const used = new Set(added.filter(({ file }) => !file.isDependency))
  // A set grows while it is walked, so what a library requires is followed too.
  for (const { jar } of used) {
    for (const mod of added) {
      if (mod.jar.providedIds.some((id) => jar.requires.includes(id))) used.add(mod)
    }
  }
  return added.filter((mod) => used.has(mod))
}

/** Reads each listed jar, taking the copy on this PC and downloading the rest aside, so no game folder is touched. */
async function readListed(group: ModGroup, loader: ModLoader, files: ModFile[], findLocal: FindLocalMod, workDir: string): Promise<ListedMod[]> {
  const listed = new Array<ListedMod>(files.length)
  await runConcurrently(
    files.map((file, index) => ({ file, index })),
    async ({ file, index }, signal) => {
      let path = await findLocal(file)
      if (!path) {
        path = join(workDir, `${file.sha1}.jar`)
        const expected = { algorithm: 'sha1' as const, digest: file.sha1 }
        await downloadVerified(requestFor(file.url, group), path, expected, () => undefined, signal)
      }
      listed[index] = { file, jar: await readModJar(path, loader) }
    },
    group.signal ?? new AbortController().signal
  )
  return listed
}

/** A Modrinth address when it has the file, else the group's own release. */
async function publishJar(group: ModGroup, path: string): Promise<ModFile> {
  const sha1 = (await hashFile(path, 'sha1'))!
  const file = { name: basename(path), sha1, size: (await stat(path)).size, isAdded: true }
  const known = (await findModSources([sha1], group.signal)).get(sha1)
  if (known) return { ...file, ...known }
  const store = await openReleaseStore(group.repo, group.credentials, MODS_RELEASE_TAG, group.signal)
  const url = await store.put(`${sha1}.jar`, async () => (await readFileIfExists(path))!)
  return { ...file, url, isClientOnly: false }
}

const asDependency = ({ name, url, sha1, size }: ModrinthFile): ModFile => ({ name, url, sha1, size, isClientOnly: false, isAdded: true, isDependency: true })

/** Libraries the added mods need and the pack lacks are fetched like a launcher does. */
async function addRequired(group: ModGroup, loader: ModLoader, packed: ListedMod[], added: ListedMod[], findLocal: FindLocalMod, workDir: string) {
  const all = [...added]
  let asked = added
  let missing = missingIds(packed, all)
  while (missing.length > 0 && asked.length > 0) {
    const found = await findRequiredFiles(asked.map(({ file }) => file.sha1), loader, group.minecraftVersion, group.signal)
    const candidates = await readListed(group, loader, found.map(asDependency), findLocal, workDir)
    asked = candidates.filter(({ jar }) => jar.providedIds.some((id) => missing.includes(id)))
    all.push(...asked)
    missing = missingIds(packed, all)
  }
  if (missing.length > 0) {
    const needy = all.find(({ jar }) => jar.requires.some((id) => missing.includes(id)))!
    throw new Error(missingMessage(needy.file.name, missing))
  }
  return all
}

/** The pack with the added mods on top, along with whatever they need. */
export async function composePack(group: ModGroup, pack: ModPack, added: ModFile[]): Promise<ModPack> {
  if (added.length === 0) return pack
  const findLocal = createLocalModFinder([group.installedModsDir, ...(await listLauncherModFolders())])
  const workDir = await makeWorkFolder('add')
  try {
    const packed = await readListed(group, pack.loader, pack.files, findLocal, workDir)
    const listed = await readListed(group, pack.loader, added, findLocal, workDir)
    const complete = await addRequired(group, pack.loader, packed, keepNeeded(packed, listed), findLocal, workDir)
    const files = dropUnusedDependencies(complete).reduce((list, { file }) => [...list, withFreeName(file, list)], pack.files)
    return { ...pack, files }
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}

/** Lists apart again mods taken for the pack's, with what that lost: who needs whom, and what never went to the server. */
export async function separateFromPack(group: ModGroup, pack: ModPack, swallowed: ModFile[], serverMods: string[] | undefined): Promise<ModPack> {
  const workDir = await makeWorkFolder('add')
  try {
    const findLocal = createLocalModFinder([group.installedModsDir, ...(await listLauncherModFolders())])
    const listed = await readListed(group, pack.loader, swallowed, findLocal, workDir)
    const separated = new Map(listed.map(({ file, jar }) => {
      const isDependency = listed.some((other) => other.jar !== jar && other.jar.requires.some((id) => jar.providedIds.includes(id)))
      const isGameOnly = !file.isClientOnly && serverMods !== undefined && !serverMods.includes(file.name)
      return [file.sha1, { ...file, title: jar.title, isAdded: true, ...(isDependency && { isDependency }), ...(isGameOnly && { isGameOnly }) }]
    }))
    return { ...pack, files: pack.files.map((file) => separated.get(file.sha1) ?? file) }
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}

/** A group with no pack starts one around the first mod picked, for the loader that mod was made for. */
export async function emptyPack(jarPath: string, minecraftVersion: string): Promise<ModPack> {
  const read = jarEntryReader(dirname(jarPath))
  const loader: ModLoader = (await read(basename(jarPath), METADATA_ENTRIES.fabric)) && !(await read(basename(jarPath), METADATA_ENTRIES.forge)) ? 'fabric' : 'forge'
  return { loader, loaderVersion: await latestLoaderVersion(loader, minecraftVersion), files: [] }
}

const withoutAdded = (pack: ModPack): ModPack => ({ ...pack, files: pack.files.filter((file) => !file.isAdded) })

export const addedFiles = (pack: ModPack): ModFile[] => pack.files.filter((file) => file.isAdded)

/** A picked mod that stops working without the one being taken out. */
export function findDependent(added: ListedMod[], sha1: string): ListedMod | undefined {
  const leaving = added.find(({ file }) => file.sha1 === sha1)
  return leaving && added.find((other) => other !== leaving && !other.file.isDependency && other.jar.requires.some((id) => leaving.jar.providedIds.includes(id)))
}

/** Only the added mods are opened: what the pack also brings never stays among them. */
async function assertNotNeeded(group: ModGroup, pack: ModPack, sha1: string): Promise<void> {
  const workDir = await makeWorkFolder('remove')
  try {
    const findLocal = createLocalModFinder([group.installedModsDir, ...(await listLauncherModFolders())])
    const dependent = findDependent(await readListed(group, pack.loader, addedFiles(pack), findLocal, workDir), sha1)
    if (dependent) throw new Error(neededMessage(dependent.jar.title ?? dependent.file.name))
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}

export async function removeFromPack(group: ModGroup, pack: ModPack, sha1: string): Promise<ModPack> {
  const isPickedByHand = addedFiles(pack).some((file) => file.sha1 === sha1 && !file.isDependency)
  if (isPickedByHand && addedFiles(pack).length > 1) await assertNotNeeded(group, pack, sha1)
  const files = pack.files.filter((file) => !file.isAdded || file.sha1 !== sha1)
  // Without pulled-in libraries there is nothing to work out again, so it leaves at once.
  if (!files.some((file) => file.isDependency)) return { ...pack, files }
  return composePack(group, withoutAdded(pack), addedFiles({ ...pack, files }))
}

export interface AddedUpdate {
  outdated: string
  file: ModFile
}

/** Newer releases of the mods picked by hand; the pack's own follow the pack. */
export async function findAddedUpdates(pack: ModPack, minecraftVersion: string): Promise<AddedUpdate[]> {
  const picked = addedFiles(pack).filter((file) => !file.isDependency)
  const newer = await findNewerFiles(picked.map((file) => file.sha1), pack.loader, minecraftVersion)
  const sources = await findModSources([...newer.values()].map((file) => file.sha1))
  return [...newer].map(([outdated, file]) => {
    // Modrinth only knows the file's name, so the mod keeps the one it gave itself, and the owner's mark.
    const { title, isGameOnly } = picked.find((old) => old.sha1 === outdated) ?? {}
    return { outdated, file: { ...file, title, isGameOnly, isClientOnly: sources.get(file.sha1)?.isClientOnly ?? false, isAdded: true } }
  })
}

export function applyAddedUpdates(group: ModGroup, pack: ModPack, updates: AddedUpdate[]): Promise<ModPack> {
  const files = addedFiles(pack).map((file) => updates.find((update) => update.outdated === file.sha1)?.file ?? file)
  return composePack(group, withoutAdded(pack), files)
}

/** Checks the picked jars, puts them online and returns the pack with them in. */
export async function addJarsToPack(group: ModGroup, pack: ModPack, paths: string[]): Promise<ModPack> {
  const picked: ModFile[] = []
  for (const path of paths) {
    group.signal?.throwIfAborted()
    const { minecraftRange, title } = await readModJar(path, pack.loader)
    if (minecraftRange && !isInVersionRange(group.minecraftVersion, minecraftRange)) {
      throw new Error(wrongVersionMessage(basename(path), group.minecraftVersion))
    }
    picked.push({ ...(await publishJar(group, path)), title })
  }
  const composed = await composePack(group, withoutAdded(pack), [...addedFiles(pack), ...picked])
  const included = new Set(addedFiles(composed).map((file) => file.sha1))
  const refused = picked.find((file) => !included.has(file.sha1))
  if (refused) throw new Error(duplicateMessage(refused.name))
  return composed
}
