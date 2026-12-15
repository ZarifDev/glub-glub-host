import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ServerOptions } from '../../../shared/contract'
import { DEFAULT_SERVER_OPTIONS, MAX_CHUNK_DISTANCE, MIN_CHUNK_DISTANCE } from '../../../shared/initial-states'
import { writeFileAtomic, readFileIfExists } from '../../storage/stored-file'
import { untuneServerCore } from './servercore-tuning'

export const MINECRAFT_PORT = 25565

/**
 * The EULA was accepted in the UI; an empty server-ip listens on every interface, Radmin included.
 * The app's own save commands would otherwise fill the chat of every operator.
 */
const FORCED_PROPERTIES: Record<string, string> = {
  'server-port': String(MINECRAFT_PORT),
  'server-ip': '',
  'broadcast-console-to-ops': 'false',
  // Map files are written off the game's thread, so saving does not freeze it.
  'sync-chunk-writes': 'false'
}

export function withServerProperty(properties: string, key: string, value: string): string {
  const line = `${key}=${value}`
  const pattern = new RegExp(`^${key}=.*$`, 'm')
  if (pattern.test(properties)) return properties.replace(pattern, line)
  const separator = properties === '' || properties.endsWith('\n') ? '' : '\n'
  return `${properties}${separator}${line}\n`
}

const DIFFICULTIES = ['peaceful', 'easy', 'normal', 'hard']
const isChunkDistance = (value: number): boolean => Number.isInteger(value) && value >= MIN_CHUNK_DISTANCE && value <= MAX_CHUNK_DISTANCE

/** The list is written by whoever can push to the group, so only known values reach the file. */
function serverOptionProperties(options: ServerOptions | undefined): Record<string, string> {
  const properties: Record<string, string> = {}
  if (options && DIFFICULTIES.includes(options.difficulty)) properties.difficulty = options.difficulty
  if (typeof options?.isPvpAllowed === 'boolean') properties.pvp = String(options.isPvpAllowed)
  return properties
}

/** Always written, chosen or not, so a value left by an earlier run never outlives the group's choice. */
export function chunkDistances(options: ServerOptions | undefined): Pick<ServerOptions, 'viewDistance' | 'simulationDistance'> {
  const chosen = { ...DEFAULT_SERVER_OPTIONS, ...options }
  return {
    viewDistance: isChunkDistance(chosen.viewDistance) ? chosen.viewDistance : DEFAULT_SERVER_OPTIONS.viewDistance,
    simulationDistance: isChunkDistance(chosen.simulationDistance) ? chosen.simulationDistance : DEFAULT_SERVER_OPTIONS.simulationDistance
  }
}

/** online-mode comes from the group: player UUIDs, and so inventories, only match across hosts that agree on it. */
export async function prepareServerFiles(serverDir: string, isOnlineMode: boolean, options?: ServerOptions): Promise<void> {
  await writeFile(join(serverDir, 'eula.txt'), 'eula=true\n')
  const propertiesPath = join(serverDir, 'server.properties')
  let properties = (await readFileIfExists(propertiesPath))?.toString('utf8') ?? ''
  const distances = chunkDistances(options)
  const forced = {
    ...serverOptionProperties(options),
    'view-distance': String(distances.viewDistance),
    'simulation-distance': String(distances.simulationDistance),
    ...FORCED_PROPERTIES,
    'online-mode': String(isOnlineMode)
  }
  for (const [key, value] of Object.entries(forced)) properties = withServerProperty(properties, key, value)
  await writeFileAtomic(propertiesPath, properties)
  // The server opens either way.
  await untuneServerCore(serverDir).catch((error: unknown) => console.warn('ServerCore não ajustado', error))
}
