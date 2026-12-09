import type { CheckItem, Group } from '../../shared/contract'
import { findRadminIp } from './radmin'

const INTERNET_PROBE_URL = 'https://api.github.com'
const INTERNET_PROBE_TIMEOUT_MS = 5_000
const NO_NETWORK_DETAIL = 'Sem rede'
const OFFLINE_DETAIL = 'Sem conexão'

export interface CheckDeps {
  readActiveGroup(): Promise<Group | undefined>
  /** Set while the app's EasyTier core runs. */
  readOwnNetworkIp(): string | undefined
  /** Download state of the core while it is not installed. */
  readNetworkSetup(): string | undefined
  retryNetworkSetup(): void
}

/** Groups the owner has not moved to EasyTier yet still count on Radmin. */
async function checkNetwork(deps: CheckDeps): Promise<CheckItem> {
  const group = await deps.readActiveGroup()
  if (!group) return { id: 'network', state: 'ok' }
  const ip = group.network ? deps.readOwnNetworkIp() : findRadminIp()
  if (ip) return { id: 'network', state: 'ok', detail: ip }
  deps.retryNetworkSetup()
  return { id: 'network', state: 'missing', detail: deps.readNetworkSetup() ?? NO_NETWORK_DETAIL, recovery: 'retry' }
}

async function checkInternet(): Promise<CheckItem> {
  try {
    await fetch(INTERNET_PROBE_URL, { method: 'HEAD', signal: AbortSignal.timeout(INTERNET_PROBE_TIMEOUT_MS) })
    return { id: 'internet', state: 'ok' }
  } catch (error) {
    console.warn('Sem internet', error)
    return { id: 'internet', state: 'missing', detail: OFFLINE_DETAIL, recovery: 'retry' }
  }
}

export const runChecks = (deps: CheckDeps): Promise<CheckItem[]> => Promise.all([checkNetwork(deps), checkInternet()])
