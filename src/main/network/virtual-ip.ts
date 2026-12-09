import { createHash } from 'node:crypto'

const VIRTUAL_NETWORK_PREFIX = '10.126'
const VIRTUAL_NETWORK_BITS = 16
const USABLE_HOSTS = 2 ** VIRTUAL_NETWORK_BITS - 2
const OCTET_BITS = 8
const OCTET_MASK = 0xff

/**
 * Same address for an account on a PC every time, so a restarted core keeps the address the lock holds;
 * the PC name keeps one account on two PCs apart.
 */
// ponytail: a hash clash between two members of one group is about n²/130k; switch to --dhcp and read the Local peer if one ever happens.
export function virtualAddressFor(login: string, pcName: string): string {
  const digest = createHash('sha256').update(`${login.toLowerCase()}\n${pcName.toLowerCase()}`).digest()
  const host = (digest.readUInt16BE(0) % USABLE_HOSTS) + 1
  return `${VIRTUAL_NETWORK_PREFIX}.${host >> OCTET_BITS}.${host & OCTET_MASK}/${VIRTUAL_NETWORK_BITS}`
}
