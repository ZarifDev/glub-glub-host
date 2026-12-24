import { shell } from 'electron'
import { basename, join } from 'node:path'
import type { Group, LocalSettings } from '../../shared/contract'
import { findCurseForgeGameDir } from '../mods/curseforge-instance'
import { findPrismInstanceFolder } from '../mods/prism-instance'
import { pathExists } from '../storage/stored-file'
import { getServerDir } from './app-paths'
import { backupsDirFor } from './backups-dir'

interface LocalGroupPlaces {
  settings: LocalSettings
  prismDir: string
  curseForgeDir: string
}

/** Only folders the app made for this group. The mods it put in a launcher's own pack stay, being the player's pack. */
export async function findLocalGroupFolders(group: Group, { settings, prismDir, curseForgeDir }: LocalGroupPlaces): Promise<string[]> {
  const { hasMods, worldFolder } = group
  // With mods the world is inside the server folder. A name that is a path would point at something else.
  const isInSaves = !hasMods && settings.savesDir && worldFolder && basename(worldFolder) === worldFolder && !/^\.*$/.test(worldFolder)
  const folders = [
    isInSaves ? join(settings.savesDir!, worldFolder) : undefined,
    settings.backupsDir ? backupsDirFor(group, settings) : undefined,
    await findPrismInstanceFolder(prismDir, group),
    await findCurseForgeGameDir(curseForgeDir, group),
    getServerDir(group)
  ]
  const found = await Promise.all(folders.map(async (folder) => (folder && (await pathExists(folder)) ? [folder] : [])))
  return found.flat()
}

/** To the Recycle Bin, so a mistake can be undone. False when something was left, such as a folder the game has open. */
export async function trashLocalGroup(group: Group, places: LocalGroupPlaces): Promise<boolean> {
  let isComplete = true
  for (const folder of await findLocalGroupFolders(group, places)) {
    await shell.trashItem(folder).catch((error: unknown) => {
      console.warn('Pasta do servidor não apagada', folder, error)
      isComplete = false
    })
  }
  return isComplete
}
