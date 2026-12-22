import type { ServerFailure } from './server-log'

/** What a play session needs from whatever is serving the world. */
export interface HostedServer {
  readonly diagnosticPid?: number
  observeTicks?(seconds: number, receive: (nanos: number[], skipped: number) => void): () => void
  readonly exited: Promise<void>
  readonly failure?: ServerFailure
  /** False while the world was never opened. */
  readonly hasReachedWorld: boolean
  readonly isOverloaded?: boolean
  /** The game holding the server lost its window, not the server. */
  readonly isGameHidden?: boolean
  /** True when the player ends it from inside the game, which is then no crash. */
  readonly isClosedByPlayer: boolean
  sendCommand(command: string): void
  stop(timeoutMs: number): Promise<void>
  kill(): void
}
