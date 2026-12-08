import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const SERVER_IP_PATTERN = /^server-ip=.*$/m
const EMPTY_SERVER_IP = 'server-ip='

async function readTextIfExists(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

/** The EULA was accepted in the UI; an empty server-ip makes the server listen on every interface, Radmin included. */
export async function prepareServerFiles(serverDir: string): Promise<void> {
  await writeFile(join(serverDir, 'eula.txt'), 'eula=true\n')
  const propertiesPath = join(serverDir, 'server.properties')
  const properties = (await readTextIfExists(propertiesPath)) ?? ''
  const updated = SERVER_IP_PATTERN.test(properties)
    ? properties.replace(SERVER_IP_PATTERN, EMPTY_SERVER_IP)
    : `${properties}${properties === '' || properties.endsWith('\n') ? '' : '\n'}${EMPTY_SERVER_IP}\n`
  await writeFile(propertiesPath, updated)
}
