import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { MinecraftLauncher } from '../../shared/contract'
import { CURSEFORGE_DATA_FOLDER, CURSEFORGE_PROFILE_FILE, findCurseForgeInstances } from '../mods/curseforge-instance'
import { findInstancesFolder, PRISM_DATA_FOLDER } from '../mods/prism-instance'
import { folderKey } from '../storage/folder-key'
import { isMissingFileError, readFileIfExists, readJsonIfExists } from '../storage/stored-file'
import { GAME_LOG, INSTANCE_GAME_FOLDERS, listFolders, MINECRAFT_FOLDER } from './game-folders'
import { readLauncherProfiles } from './official-profiles'

const PRISM_LAST_LAUNCH = /^lastLaunchTime=(\d+)\s*$/im
const WITHOUT_PLAY_HISTORY = 0
const LAUNCHER_ORDER: readonly MinecraftLauncher[] = ['minecraft', 'prism', 'curseforge']

export function pickLauncher(installed: readonly MinecraftLauncher[], playedAt: Partial<Record<MinecraftLauncher, number>>): MinecraftLauncher | undefined {
  return LAUNCHER_ORDER.filter((launcher) => installed.includes(launcher))
    .sort((first, second) => (playedAt[second] ?? WITHOUT_PLAY_HISTORY) - (playedAt[first] ?? WITHOUT_PLAY_HISTORY))[0]
}

function playedDate(value: unknown): number {
  return typeof value === 'string' ? Math.max(0, Date.parse(value) || 0) : WITHOUT_PLAY_HISTORY
}

async function latestGameLog(gameDir: string): Promise<number> {
  try {
    return (await stat(join(gameDir, GAME_LOG))).mtimeMs
  } catch (error) {
    if (!isMissingFileError(error)) console.warn('Histórico de jogo não lido', gameDir, error)
    return WITHOUT_PLAY_HISTORY
  }
}

async function latestPrismPlay(instances: string[]): Promise<number> {
  const history = await Promise.all(instances.map(async (instance) => {
    const settings = await readFileIfExists(join(instance, 'instance.cfg')).catch((error: unknown) => {
      console.warn('Histórico do Prism não lido', instance, error)
      return undefined
    })
    const lastLaunch = Number(PRISM_LAST_LAUNCH.exec(settings?.toString('utf8') ?? '')?.[1]) || 0
    const logs = await Promise.all(INSTANCE_GAME_FOLDERS.map((folder) => latestGameLog(join(instance, folder))))
    return Math.max(lastLaunch, ...logs)
  }))
  return Math.max(WITHOUT_PLAY_HISTORY, ...history)
}

async function latestCurseForgePlay(instances: string[]): Promise<number> {
  const history = await Promise.all(instances.map(async (instance) => {
    const [profile, log] = await Promise.all([
      readJsonIfExists<{ lastPlayed?: unknown }>(join(instance, CURSEFORGE_PROFILE_FILE)).catch((error: unknown) => {
        console.warn('Histórico do CurseForge não lido', instance, error)
        return undefined
      }),
      latestGameLog(instance)
    ])
    return Math.max(playedDate(profile?.lastPlayed), log)
  }))
  return Math.max(WITHOUT_PLAY_HISTORY, ...history)
}

async function latestOfficialPlay(appData: string, otherGameDirs: Set<string>): Promise<number> {
  const minecraftDir = join(appData, MINECRAFT_FOLDER)
  const profiles = await readLauncherProfiles(minecraftDir)
  const gameDirs = new Set([minecraftDir, ...profiles.flatMap(({ gameDir }) => gameDir ? [gameDir] : [])])
  const logs = await Promise.all([...gameDirs].filter((dir) => !otherGameDirs.has(folderKey(dir))).map(latestGameLog))
  return Math.max(WITHOUT_PLAY_HISTORY, ...profiles.map(({ lastUsed }) => playedDate(lastUsed)), ...logs)
}

async function listInstances(findRoot: Promise<string | undefined>): Promise<string[]> {
  try {
    const root = await findRoot
    return root ? await listFolders(root) : []
  } catch (error) {
    console.warn('Perfis do launcher não lidos', error)
    return []
  }
}

export async function readLauncherHistory(appData: string): Promise<Record<MinecraftLauncher, number>> {
  const prismDir = join(appData, PRISM_DATA_FOLDER)
  const [prism, curseForge] = await Promise.all([
    listInstances(findInstancesFolder(prismDir).then((root) => root ?? join(prismDir, 'instances'))),
    listInstances(findCurseForgeInstances(join(appData, CURSEFORGE_DATA_FOLDER)))
  ])
  const otherGameDirs = new Set([
    ...prism.flatMap((instance) => INSTANCE_GAME_FOLDERS.map((folder) => join(instance, folder))),
    ...curseForge
  ].map(folderKey))
  const [prismPlayed, cursePlayed, officialPlayed] = await Promise.all([
    latestPrismPlay(prism), latestCurseForgePlay(curseForge), latestOfficialPlay(appData, otherGameDirs)
  ])
  return { prism: prismPlayed, curseforge: cursePlayed, minecraft: officialPlayed }
}
