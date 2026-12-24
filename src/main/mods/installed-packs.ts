import { readdir } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import type { InstalledPack } from '../../shared/contract'
import { pathExists, readFileIfExists } from '../storage/stored-file'
import { packTitle, readInstalledModpack } from './detect-modpack'
import { listLauncherModFolders } from './local-mod-finder'
import { INSTANCE_SETTINGS_FILE } from './prism-instance'

// Prism's game folder inside an instance, which says nothing about the pack's name.
const GAME_FOLDER_NAMES = new Set(['minecraft', '.minecraft'])
const INSTANCE_NAME_LINE = /^name=(.+)$/m
const OFFICIAL_LAUNCHER_NAME = 'Minecraft'

const hasJars = async (folder: string): Promise<boolean> =>
  (await pathExists(folder)) && (await readdir(folder)).some((name) => name.toLowerCase().endsWith('.jar'))

/** The pack's own name when the launcher recorded it, else the instance's, else its folder. */
export async function packNameOf(gameDir: string): Promise<string> {
  const pack = await readInstalledModpack(gameDir)
  if (pack) return packTitle(pack)
  const instanceName = INSTANCE_NAME_LINE.exec((await readFileIfExists(join(dirname(gameDir), INSTANCE_SETTINGS_FILE)))?.toString('utf8') ?? '')?.[1].trim()
  if (instanceName) return instanceName
  if (!GAME_FOLDER_NAMES.has(basename(gameDir))) return basename(gameDir)
  const instance = basename(dirname(gameDir))
  return instance === 'Roaming' ? OFFICIAL_LAUNCHER_NAME : instance
}

export async function listInstalledPacks(): Promise<InstalledPack[]> {
  const packs: InstalledPack[] = []
  for (const modsFolder of await listLauncherModFolders()) {
    try {
      if (!(await hasJars(modsFolder))) continue
      const folder = dirname(modsFolder)
      packs.push({ folder, name: await packNameOf(folder) })
    } catch (error) {
      // One broken instance does not hide the others.
      console.warn('Instância não lida', modsFolder, error)
    }
  }
  return packs
}
