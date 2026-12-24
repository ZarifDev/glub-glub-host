import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import type { GroupSettings, ServerOptions } from '../../../shared/contract'
import { resolveDedicatedProperties, type DedicatedProperties } from '../../../shared/server-properties'
import { DEFAULT_SERVER_OPTIONS, MAX_CHUNK_DISTANCE, MIN_CHUNK_DISTANCE, withoutLegacyDistances } from '../../../shared/initial-states'
import { writeFileAtomic, readFileIfExists } from '../../storage/stored-file'
import { readDifficulty, readGameMode, readHardcore } from '../../world/level-data'
import { LEVEL_FILE } from '../../world/world-files'
import { restoreEntityTicks } from './entity-ticks'
import { newWorldProperties } from './new-world-properties'

type ServerSettings = Pick<GroupSettings, 'isOnlineMode' | 'serverOptions' | 'minecraftVersion'>

export const MINECRAFT_PORT = 25565
const PROPERTIES_FILE = 'server.properties'

/**
 * The EULA was accepted in the UI; an empty server-ip listens on every interface, Radmin included.
 * The app's own save commands would otherwise fill the chat of every operator.
 */
const FORCED_PROPERTIES: Record<string, string> = {
  'server-port': String(MINECRAFT_PORT),
  'server-ip': '',
  'broadcast-console-to-ops': 'false'
}

const propertyPattern = (key: string) => new RegExp('^[ \\t]*' + key + '(?:[ \\t]*[=:][ \\t]*|[ \\t]+|$)(.*)$', 'gm')

/** Java reads the file letter by letter: a slash opens a code, and other alphabets only pass as one. */
const escapeValue = (value: string): string =>
  value.replace(/\\/g, '\\\\').replace(/[^ -~]/g, (letter) => `\\u${letter.charCodeAt(0).toString(16).padStart(4, '0')}`)

export function withServerProperty(properties: string, key: string, value: string): string {
  const line = `${key}=${escapeValue(value)}`
  const pattern = propertyPattern(key)
  if (pattern.test(properties)) return properties.replace(pattern, () => line)
  const separator = properties === '' || properties.endsWith('\n') ? '' : '\n'
  return `${properties}${separator}${line}\n`
}

const readServerProperty = (properties: string, key: string): string | undefined => [...properties.matchAll(propertyPattern(key))].at(-1)?.[1].trim()

const readProperties = async (serverDir: string): Promise<string> => (await readFileIfExists(join(serverDir, PROPERTIES_FILE)))?.toString('utf8') ?? ''

const resolvePropertiesIn = (properties: string, options: ServerOptions | undefined): DedicatedProperties =>
  resolveDedicatedProperties(options?.chosenProperties, (name) => readServerProperty(properties, name))

/** What a dedicated server opens with on this PC. */
export const readDedicatedProperties = async (serverDir: string, options: ServerOptions | undefined): Promise<DedicatedProperties> =>
  resolvePropertiesIn(await readProperties(serverDir), options)

// In the order the game numbers them.
const DIFFICULTIES = ['peaceful', 'easy', 'normal', 'hard']
const GAME_MODES = ['survival', 'creative', 'adventure', 'spectator']
const isChunkDistance = (value: number): boolean => Number.isInteger(value) && value >= MIN_CHUNK_DISTANCE && value <= MAX_CHUNK_DISTANCE

/** The dedicated server sets the world to its own file's values at every start, undoing what was chosen in the game. */
async function worldProperties(worldDir: string, settings: ServerSettings): Promise<Record<string, string>> {
  try {
    const file = await readFileIfExists(join(worldDir, LEVEL_FILE))
    if (!file) return newWorldProperties(settings)
    const level = gunzipSync(file)
    const difficulty = DIFFICULTIES[readDifficulty(level) ?? -1]
    const gamemode = GAME_MODES[readGameMode(level) ?? -1]
    const isHardcore = readHardcore(level)
    return { ...(difficulty && { difficulty }), ...(gamemode && { gamemode }), ...(isHardcore !== undefined && { hardcore: String(isHardcore) }) }
  } catch (error) {
    console.warn('Dificuldade e modo do mundo não lidos', error)
    return {}
  }
}

/** Always written, chosen or not, so a value left by an earlier run never outlives the group's choice. */
export function chunkDistances(options: ServerOptions | undefined): Pick<ServerOptions, 'viewDistance' | 'simulationDistance'> {
  const chosen = withoutLegacyDistances({ ...DEFAULT_SERVER_OPTIONS, ...options })
  return {
    viewDistance: isChunkDistance(chosen.viewDistance) ? chosen.viewDistance : DEFAULT_SERVER_OPTIONS.viewDistance,
    simulationDistance: isChunkDistance(chosen.simulationDistance) ? chosen.simulationDistance : DEFAULT_SERVER_OPTIONS.simulationDistance
  }
}

/** online-mode comes from the group: player UUIDs, and so inventories, only match across hosts that agree on it. */
export async function prepareServerFiles(serverDir: string, worldDir: string, settings: ServerSettings): Promise<void> {
  const { isOnlineMode = true, serverOptions: options } = settings
  await writeFile(join(serverDir, 'eula.txt'), 'eula=true\n')
  let properties = await readProperties(serverDir)
  const distances = chunkDistances(options)
  const written = {
    ...(await worldProperties(worldDir, settings)),
    ...resolvePropertiesIn(properties, options),
    ...(typeof options?.isPvpAllowed === 'boolean' && { pvp: String(options.isPvpAllowed) }),
    'view-distance': String(distances.viewDistance),
    'simulation-distance': String(distances.simulationDistance),
    ...FORCED_PROPERTIES,
    'online-mode': String(isOnlineMode)
  }
  for (const [key, value] of Object.entries(written)) properties = withServerProperty(properties, key, value)
  await writeFileAtomic(join(serverDir, PROPERTIES_FILE), properties)
  await restoreEntityTicks([serverDir])
}
