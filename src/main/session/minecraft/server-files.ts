import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ServerOptions } from '../../../shared/contract'
import { MAX_CHUNK_DISTANCE, MIN_CHUNK_DISTANCE } from '../../../shared/initial-states'
import { readFileIfExists } from '../../storage/stored-file'

export const MINECRAFT_PORT = 25565

/**
 * The EULA was accepted in the UI; an empty server-ip listens on every interface, Radmin included.
 * The app's own save commands would otherwise fill the chat of every operator.
 */
const FORCED_PROPERTIES: Record<string, string> = { 'server-port': String(MINECRAFT_PORT), 'server-ip': '', 'broadcast-console-to-ops': 'false' }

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
  if (!options) return {}
  const { difficulty, isPvpAllowed, viewDistance, simulationDistance } = options
  const properties: Record<string, string> = {}
  if (DIFFICULTIES.includes(difficulty)) properties.difficulty = difficulty
  if (typeof isPvpAllowed === 'boolean') properties.pvp = String(isPvpAllowed)
  if (isChunkDistance(viewDistance)) properties['view-distance'] = String(viewDistance)
  if (isChunkDistance(simulationDistance)) properties['simulation-distance'] = String(simulationDistance)
  return properties
}

/** online-mode comes from the group: player UUIDs, and so inventories, only match across hosts that agree on it. */
export async function prepareServerFiles(serverDir: string, isOnlineMode: boolean, options?: ServerOptions): Promise<void> {
  await writeFile(join(serverDir, 'eula.txt'), 'eula=true\n')
  const propertiesPath = join(serverDir, 'server.properties')
  let properties = (await readFileIfExists(propertiesPath))?.toString('utf8') ?? ''
  const forced = { ...serverOptionProperties(options), ...FORCED_PROPERTIES, 'online-mode': String(isOnlineMode) }
  for (const [key, value] of Object.entries(forced)) properties = withServerProperty(properties, key, value)
  await writeFile(propertiesPath, properties)
}
