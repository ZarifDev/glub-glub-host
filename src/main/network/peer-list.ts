import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { NETWORK_RPC_ADDRESS } from './core-launch'

const execFileAsync = promisify(execFile)

const CLI_TIMEOUT_MS = 5_000
const LOCAL_PEER_COST = 'Local'
const UNEXPECTED_OUTPUT_MESSAGE = 'Lista de peers inesperada'

export interface NetworkPeer {
  ipv4: string
  hostname: string
  /** This PC's own node. */
  isLocal: boolean
}

type PeerEntry = Partial<Record<'ipv4' | 'hostname' | 'cost', unknown>>

/** Output of `easytier-cli -o json peer list`; entries without an address, such as relays, are left out. */
export function parsePeerList(output: string): NetworkPeer[] {
  const parsed: unknown = JSON.parse(output)
  if (!Array.isArray(parsed)) throw new Error(UNEXPECTED_OUTPUT_MESSAGE)
  return (parsed as PeerEntry[]).flatMap(({ ipv4, hostname, cost }) =>
    typeof ipv4 === 'string' && ipv4 !== '' && typeof hostname === 'string' ? [{ ipv4, hostname, isLocal: cost === LOCAL_PEER_COST }] : []
  )
}

export async function listNetworkPeers(cliPath: string): Promise<NetworkPeer[]> {
  const args = ['--rpc-portal', NETWORK_RPC_ADDRESS, '--output', 'json', 'peer', 'list']
  const { stdout } = await execFileAsync(cliPath, args, { windowsHide: true, timeout: CLI_TIMEOUT_MS })
  return parsePeerList(stdout)
}
