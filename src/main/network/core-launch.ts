import type { GroupNetwork } from '../../shared/contract'
import { MINECRAFT_PORT } from '../session/minecraft/server-files'
import { publicPeersOf } from './group-network'

/** Not EasyTier's defaults, so an EasyTier the user runs on their own does not clash. */
export const NETWORK_RPC_ADDRESS = '127.0.0.1:47626'
const NETWORK_LISTEN_PORT = 47627
export const FORWARDED_GAME_PORT = 25570
export const LOOPBACK_ADDRESS = '127.0.0.1'
const INSTANCE_NAME = 'glub-glub-host'
const FILE_LOG_LEVEL = 'warn'

export interface CoreOptions {
  network: GroupNetwork
  hostname: string
  /** Address with prefix, e.g. 10.126.4.20/16. */
  virtualAddress: string
  /** Virtual IP of the current host, reached through localhost:FORWARDED_GAME_PORT. */
  forwardTo?: string
  logDir: string
}

export interface CoreLaunch {
  args: string[]
  /** The secret goes through the environment, which other users cannot read the way they read command lines. */
  env: Record<string, string>
}

export const forwardRule = (hostIp: string): string =>
  `tcp://${LOOPBACK_ADDRESS}:${FORWARDED_GAME_PORT}/${hostIp}:${MINECRAFT_PORT}`

export function buildCoreLaunch({ network, hostname, virtualAddress, forwardTo, logDir }: CoreOptions): CoreLaunch {
  const args = [
    '--network-name', network.name,
    // No TUN device, so no admin rights: the host's core hands incoming connections to the server on 127.0.0.1.
    '--no-tun', 'true',
    // Binding to the physical card only fixes routes of a TUN device; with it on, connectors failed behind other adapters.
    '--bind-device', 'false',
    // The listener is public: other networks may not relay through this PC.
    '--private-mode', 'true',
    '--ipv4', virtualAddress,
    '--hostname', hostname,
    '--instance-name', INSTANCE_NAME,
    '--rpc-portal', NETWORK_RPC_ADDRESS,
    '--listeners', `tcp://0.0.0.0:${NETWORK_LISTEN_PORT}`, `udp://0.0.0.0:${NETWORK_LISTEN_PORT}`,
    '--file-log-dir', logDir,
    '--file-log-level', FILE_LOG_LEVEL,
    ...publicPeersOf(network).flatMap((peer) => ['--peers', peer])
  ]
  if (forwardTo) args.push('--port-forward', forwardRule(forwardTo))
  return { args, env: { ET_NETWORK_SECRET: network.secret } }
}
