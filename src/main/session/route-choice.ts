import type { HostLock } from '../../shared/contract'
import { MINECRAFT_PORT } from './minecraft/server-files'
import { fetchOnlinePlayers } from './minecraft/server-list-ping'

// Above this the game starts to feel late.
const SLOW_ROUTE_MS = 150
// The relay has to be clearly faster to be worth leaving Radmin.
const RELAY_WORTH_RATIO = 0.7
// About a minute of measurements: one spike alone never changes the route.
const REMEMBERED_SAMPLES = 4
// Leaving a Radmin that fails is immediate; going back waits for it to hold, so the address never ping-pongs.
const ANSWERS_TO_TRUST_RADMIN = 2
const NO_ROUTE_MESSAGE = 'Servidor sem resposta em nenhum caminho'

export interface Route {
  address: string
  players: string[]
}

/** Measures Radmin and the relay together every time, so the better one is already known when it is needed. */
export class RouteChooser {
  private readonly samples = new Map<string, number[]>()
  private radminAnswersInARow = ANSWERS_TO_TRUST_RADMIN

  async find({ radminIp, relayAddress }: HostLock): Promise<Route> {
    const [radmin, relay] = await Promise.all([this.measure(radminIp), relayAddress ? this.measure(relayAddress) : undefined])
    this.radminAnswersInARow = radmin ? this.radminAnswersInARow + 1 : 0
    const isRadminShaky = this.radminAnswersInARow < ANSWERS_TO_TRUST_RADMIN
    if (relay && (!radmin || isRadminShaky || this.isClearlyBetter(relay.address, radmin.address))) return relay
    if (radmin) return radmin
    throw new Error(NO_ROUTE_MESSAGE)
  }

  private async measure(address: string): Promise<Route | undefined> {
    const startedAt = Date.now()
    try {
      const players = await fetchOnlinePlayers(address, MINECRAFT_PORT)
      this.remember(address, Date.now() - startedAt)
      return { address, players }
    } catch {
      return undefined
    }
  }

  private remember(address: string, elapsedMs: number): void {
    this.samples.set(address, [...(this.samples.get(address) ?? []), elapsedMs].slice(-REMEMBERED_SAMPLES))
  }

  /** The lower middle of the recent answers. */
  private typicalMs(address: string): number {
    const sorted = [...this.samples.get(address)!].sort((first, second) => first - second)
    return sorted[Math.floor((sorted.length - 1) / 2)]
  }

  private isClearlyBetter(relay: string, radmin: string): boolean {
    const radminMs = this.typicalMs(radmin)
    return radminMs > SLOW_ROUTE_MS && this.typicalMs(relay) < radminMs * RELAY_WORTH_RATIO
  }
}
