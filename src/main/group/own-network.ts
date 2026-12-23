import type { Group } from '../../shared/contract'
import { RecoverableError } from '../../shared/describe-error'
import { generateNetworkSuffix } from '../../shared/generate-radmin-access'
import type { RadminNetworks } from '../setup/radmin-network'

type OwnNetwork = Pick<Group, 'radminNetwork' | 'radminPassword'>

/** The name of the owner's network, another one when Radmin refuses the chosen. Undefined when Radmin could not be driven. */
export async function joinOwnNetwork(radmin: Pick<RadminNetworks, 'join'>, network: OwnNetwork, signal?: AbortSignal): Promise<string | undefined> {
  try {
    return (await radmin.join(network, true, signal)) ? network.radminNetwork : undefined
  } catch (refusal) {
    if (!(refusal instanceof RecoverableError)) throw refusal
    console.warn('Nome de rede recusado, tentando outro', refusal)
    const radminNetwork = `${network.radminNetwork}-${generateNetworkSuffix()}`
    return (await radmin.join({ ...network, radminNetwork }, true, signal)) ? radminNetwork : undefined
  }
}
