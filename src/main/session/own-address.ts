import { BlockList, isIPv6 } from 'node:net'
import { networkInterfaces } from 'node:os'

const familyOf = (address: string): 'ipv4' | 'ipv6' => (isIPv6(address) ? 'ipv6' : 'ipv4')

/** True for any address of this PC: localhost, the home network or Radmin. */
export function isOwnAddress(loggedAddress: string): boolean {
  const address = loggedAddress.replace(/^\[|\]$/g, '')
  // BlockList compares addresses rather than text, so every spelling of the same IPv6 address matches.
  const own = new BlockList()
  for (const face of Object.values(networkInterfaces()).flatMap((faces) => faces ?? [])) {
    own.addAddress(face.address, familyOf(face.address))
  }
  return own.check(address, familyOf(address))
}
