import { readFileIfExists, writeFileAtomic } from '../../storage/stored-file'
import type { SessionStatus, WorldRepo } from '../../../shared/contract'
import { findEntry, readCompound, TAG_COMPOUND, TAG_STRING } from '../../world/nbt'
import { isUploadLock } from '../../../shared/host-lock'

/** The game's multiplayer list, so nobody has to type an address or try to open the hosted world. */
export const SERVER_LIST_FILE = 'servers.dat'

const OWN_SERVER_ADDRESS = 'localhost'
const TAG_LIST = 9
const LIST_TAG = 'servers'
const NAME_TAG = 'name'
const ADDRESS_TAG = 'ip'
const ROOT_PAYLOAD_START = 3

const sized = (text: string): Buffer => {
  const bytes = Buffer.from(text, 'utf8')
  const length = Buffer.alloc(2)
  length.writeUInt16BE(bytes.length)
  return Buffer.concat([length, bytes])
}
const textTag = (name: string, value: string): Buffer => Buffer.concat([Buffer.from([TAG_STRING]), sized(name), sized(value)])
const serverCompound = (name: string, address: string): Buffer =>
  Buffer.concat([textTag(NAME_TAG, name), textTag(ADDRESS_TAG, address), Buffer.from([0])])

function listHeader(count: number): Buffer {
  const header = Buffer.alloc(5)
  header.writeUInt8(TAG_COMPOUND)
  header.writeInt32BE(count, 1)
  return header
}

const emptyServerList = (): Buffer =>
  Buffer.concat([Buffer.from([TAG_COMPOUND, 0, 0, TAG_LIST]), sized(LIST_TAG), listHeader(0), Buffer.from([0])])

/** Where the group's server answers right now, if anywhere. */
export function serverAddressOf({ phase, host, hostAddress }: SessionStatus): string | undefined {
  if (phase === 'hosting') return OWN_SERVER_ADDRESS
  if (phase !== 'remote-host' || !host || isUploadLock(host)) return undefined
  return hostAddress ?? host.radminIp
}

/**
 * The list with the entry called `name` pointing at `address`, everything else byte for byte.
 * Undefined when nothing has to change.
 */
export function withListedServer(list: Buffer, name: string, address: string): Buffer | undefined {
  const servers = findEntry(readCompound(list, ROOT_PAYLOAD_START).entries, LIST_TAG, TAG_LIST)
  if (!servers) return undefined
  const count = list.readInt32BE(servers.payloadStart + 1)
  let cursor = servers.payloadStart + listHeader(count).length
  for (let index = 0; index < count; index++) {
    const { entries, end } = readCompound(list, cursor)
    const label = findEntry(entries, NAME_TAG, TAG_STRING)
    const current = findEntry(entries, ADDRESS_TAG, TAG_STRING)
    if (label && current && list.toString('utf8', label.payloadStart + 2, label.end) === name) {
      if (list.toString('utf8', current.payloadStart + 2, current.end) === address) return undefined
      return Buffer.concat([list.subarray(0, current.start), textTag(ADDRESS_TAG, address), list.subarray(current.end)])
    }
    cursor = end
  }
  return Buffer.concat([
    list.subarray(0, servers.payloadStart),
    listHeader(count + 1),
    list.subarray(servers.payloadStart + listHeader(count).length, servers.end),
    serverCompound(name, address),
    list.subarray(servers.end)
  ])
}

export async function listServer(path: string, name: string, address: string): Promise<void> {
  const list = (await readFileIfExists(path)) ?? emptyServerList()
  const next = withListedServer(list, name, address)
  if (next) await writeFileAtomic(path, next)
}

// An address that only answers while this app is open.
const THROUGH_APP_PREFIX = '127.'

/**
 * Keeps each group's entry pointing where its server answers. An address through the app is put back to the
 * host's own as soon as it stops working, so the entry never leads nowhere.
 */
export function keepServerListed(write: (group: WorldRepo, address: string) => Promise<void>) {
  const directAddresses = new Map<string, string>()
  return (group: WorldRepo & { name: string }, status: SessionStatus): Promise<void> => {
    const key = `${group.owner}/${group.name}`
    const address = serverAddressOf(status) ?? directAddresses.get(key)
    if (!address) return Promise.resolve()
    if (address.startsWith(THROUGH_APP_PREFIX) && status.host) directAddresses.set(key, status.host.radminIp)
    else directAddresses.delete(key)
    return write(group, address)
  }
}
