import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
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

/** online-mode comes from the group: player UUIDs, and so inventories, only match across hosts that agree on it. */
export async function prepareServerFiles(serverDir: string, isOnlineMode: boolean): Promise<void> {
  await writeFile(join(serverDir, 'eula.txt'), 'eula=true\n')
  const propertiesPath = join(serverDir, 'server.properties')
  let properties = (await readFileIfExists(propertiesPath))?.toString('utf8') ?? ''
  const forced = { ...FORCED_PROPERTIES, 'online-mode': String(isOnlineMode) }
  for (const [key, value] of Object.entries(forced)) properties = withServerProperty(properties, key, value)
  await writeFile(propertiesPath, properties)
}
