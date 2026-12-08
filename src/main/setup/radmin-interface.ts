import type { NetworkInterfaceInfo } from 'node:os'

export type NetworkInterfaces = Record<string, NetworkInterfaceInfo[] | undefined>

const RADMIN_INTERFACE_NAME = 'radmin'
const RADMIN_ADDRESS_PREFIX = '26.'

export function pickRadminIp(interfaces: NetworkInterfaces): string | undefined {
  for (const [name, addresses] of Object.entries(interfaces)) {
    if (!name.toLowerCase().includes(RADMIN_INTERFACE_NAME)) continue
    const match = addresses?.find(
      (address) => address.family === 'IPv4' && address.address.startsWith(RADMIN_ADDRESS_PREFIX)
    )
    if (match) return match.address
  }
  return undefined
}
