import { randomBytes } from 'node:crypto'
import type { GroupNetwork } from '../../shared/contract'

// Official public node. It gets overloaded (EasyTier issue #1566), so a group can list its own nodes in its settings.
export const DEFAULT_PUBLIC_PEERS = ['tcp://public.easytier.top:11010']
const NETWORK_NAME_PREFIX = 'glub-'
const NETWORK_NAME_RANDOM_BYTES = 12
const NETWORK_SECRET_RANDOM_BYTES = 32

export const generateGroupNetwork = (): GroupNetwork => ({
  name: NETWORK_NAME_PREFIX + randomBytes(NETWORK_NAME_RANDOM_BYTES).toString('hex'),
  secret: randomBytes(NETWORK_SECRET_RANDOM_BYTES).toString('base64url')
})

export const publicPeersOf = (network: GroupNetwork): string[] => (network.peers?.length ? network.peers : DEFAULT_PUBLIC_PEERS)

export const isSameNetwork = (first: GroupNetwork | undefined, second: GroupNetwork | undefined): boolean =>
  first?.name === second?.name && first?.secret === second?.secret && String(first?.peers) === String(second?.peers)
