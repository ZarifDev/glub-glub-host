import type { HostLock } from '../../shared/contract'
import { serverIpOf } from '../session/host-lease'
import { MINECRAFT_PORT } from '../session/minecraft/server-files'
import { FORWARDED_GAME_PORT, LOOPBACK_ADDRESS } from './core-launch'
import type { VirtualNetwork } from './virtual-network'

export interface HostRoute {
  host: string
  port: number
  /** What the player pastes in Minecraft. */
  joinAddress: string
}

/**
 * Without a TUN device the host's virtual IP is not routable here, so its server is reached through
 * a forward on localhost. Undefined when this PC is not in the host's network.
 */
export function openRouteToHost(lock: HostLock, network: Pick<VirtualNetwork, 'forwardTo'> | undefined): HostRoute | undefined {
  const ip = serverIpOf(lock)
  if (lock.network !== 'easytier') return { host: ip, port: MINECRAFT_PORT, joinAddress: ip }
  if (!network) return undefined
  network.forwardTo(ip)
  return { host: LOOPBACK_ADDRESS, port: FORWARDED_GAME_PORT, joinAddress: `localhost:${FORWARDED_GAME_PORT}` }
}
