import { createHash } from 'node:crypto'
import { join } from 'node:path'
import type { GroupSettings } from '../../../shared/contract'
import { getRuntimeDir } from '../../app/app-paths'
import { hasInstaller } from '../../mods/loader-releases'
import { remoteZip } from '../../mods/remote-zip'
import { listZipEntries, readZipData, type ZipSource } from '../../mods/zip-entry'
import { fetchVersionDetails, type VersionDetails } from '../../setup/version-manifest'
import { readFileIfExists, writeFileAtomic } from '../../storage/stored-file'
import { parseAuthorNames, parseIntermediary, parsePlayersNames, parseSearge, teachGame, type RuntimeNames } from './game-names'
import { GAME_PARTS, GAME_TYPES } from './game-parts'
import { OLD_GAME_PARTS, OLD_GAME_TYPES } from './old-game-parts'

const INTERMEDIARY_MAVEN = 'https://maven.fabricmc.net/net/fabricmc/intermediary'
const SEARGE_MAVEN = 'https://maven.minecraftforge.net/de/oceanlabs/mcp/mcp_config'
// The same list, before it had a place of its own.
const OLD_SEARGE_MAVEN = 'https://maven.minecraftforge.net/de/oceanlabs/mcp/mcp'
const NOT_FOUND = 404
const HASH_LENGTH = 8
/** There under this name only in a game that ships with its authors' names. */
const MINECRAFT_CLASS_FILE = 'net/minecraft/client/Minecraft.class'

type Loader = NonNullable<GroupSettings['mods']>['loader']

async function fetchIfPublished(url: string, signal: AbortSignal): Promise<Buffer | undefined> {
  const response = await fetch(url, { signal })
  if (response.status === NOT_FOUND) return undefined
  if (!response.ok) throw new Error(`Nomes do jogo responderam ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

const inMemory = (content: Buffer): ZipSource => ({ size: content.length, read: async (position, length) => content.subarray(position, position + length) })

async function fetchZippedText(url: string, entryName: string, signal: AbortSignal): Promise<string | undefined> {
  const content = await fetchIfPublished(url, signal)
  if (!content) return undefined
  const source = inMemory(content)
  const entry = (await listZipEntries(source))?.get(entryName)
  return entry && (await readZipData(source, entry))?.toString('utf8')
}

const fetchSearge = (version: string, signal: AbortSignal): Promise<string | undefined> =>
  fetchZippedText(`${SEARGE_MAVEN}/${version}/mcp_config-${version}.zip`, 'config/joined.tsrg', signal)

async function fetchRuntimeNames(loader: Loader, version: string, signal: AbortSignal): Promise<RuntimeNames | undefined> {
  if (hasInstaller(loader)) {
    const list = await fetchSearge(version, signal)
    return list ? parseSearge(list) : undefined
  }
  const list = await fetchZippedText(`${INTERMEDIARY_MAVEN}/${version}/intermediary-${version}-v2.jar`, 'mappings/mappings.tiny', signal)
  return list ? parseIntermediary(list) : undefined
}

async function shipsWithAuthorNames({ downloads: { client } }: VersionDetails, signal: AbortSignal): Promise<boolean> {
  return client !== undefined && (await listZipEntries(remoteZip(client.url, client.size, signal)))?.has(MINECRAFT_CLASS_FILE) === true
}

async function teachOldGame(version: string, loader: Loader | undefined, signal: AbortSignal): Promise<string | undefined> {
  const list = (await fetchSearge(version, signal)) ?? (await fetchZippedText(`${OLD_SEARGE_MAVEN}/${version}/mcp-${version}-srg.zip`, 'joined.srg', signal))
  if (!list) return undefined
  const isForge = loader !== undefined && hasInstaller(loader)
  const runtime = loader && !isForge ? await fetchRuntimeNames(loader, version, signal) : undefined
  if (loader && !isForge && !runtime) return undefined
  return teachGame({ authors: parsePlayersNames(list), runtime, mayRestoreAuthorNames: isForge, isOld: true })
}

async function findLine({ minecraftVersion, mods }: GroupSettings, signal: AbortSignal): Promise<string | undefined> {
  const details = await fetchVersionDetails(minecraftVersion, signal)
  const list = details.downloads.client_mappings
  if (!list) return (await shipsWithAuthorNames(details, signal)) ? teachGame({ mayRestoreAuthorNames: true }) : teachOldGame(minecraftVersion, mods?.loader, signal)
  const [text, runtime] = await Promise.all([fetchIfPublished(list.url, signal), mods && fetchRuntimeNames(mods.loader, minecraftVersion, signal)])
  // Such a loader always renames, so without its list nothing would be found.
  if (mods && !hasInstaller(mods.loader) && !runtime) return undefined
  return text && teachGame({ authors: parseAuthorNames(text.toString('utf8')), runtime, mayRestoreAuthorNames: mods !== undefined && hasInstaller(mods.loader) })
}

/**
 * What this group's game calls the parts the agent needs, worked out from the lists its makers publish and then kept.
 * Undefined when the world cannot be opened in it.
 */
export async function readGameNames(settings: GroupSettings, signal: AbortSignal): Promise<string | undefined> {
  const { minecraftVersion, mods } = settings
  const asked = createHash('sha1').update(JSON.stringify([GAME_PARTS, GAME_TYPES, OLD_GAME_PARTS, OLD_GAME_TYPES])).digest('hex').slice(0, HASH_LENGTH)
  const path = join(getRuntimeDir(), `lan-names-${minecraftVersion}-${mods?.loader ?? 'vanilla'}-${asked}.txt`)
  const kept = await readFileIfExists(path)
  if (kept) return kept.toString('utf8')
  const line = await findLine(settings, signal)
  if (line) await writeFileAtomic(path, Buffer.from(line))
  return line
}
