import type { Group, NetworkKind } from '../../shared/contract'
import { waitForRadminIp } from '../setup/radmin'
import type { VirtualNetwork } from './virtual-network'

export interface ServerAddress {
  ip: string
  network: NetworkKind
}

/** Groups the owner has not moved to EasyTier yet still host over Radmin. */
export async function findOwnServerAddress(
  group: Group,
  network: Pick<VirtualNetwork, 'waitForOwnIp'>,
  signal: AbortSignal
): Promise<ServerAddress> {
  if (group.network) return { ip: await network.waitForOwnIp(signal), network: 'easytier' }
  return { ip: await waitForRadminIp(signal), network: 'radmin' }
}
