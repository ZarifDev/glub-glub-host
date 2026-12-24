import { MinecraftServerProcess } from './minecraft-server'
import type { ServerLaunch } from './server-arguments'
import type { ServerFailure } from './server-log'

/** Long enough to write a new world to the disk. */
const SAVE_TIMEOUT_MS = 60_000

export interface WorldCreation {
  isCreated: boolean
  failure?: ServerFailure
  hasReachedWorld: boolean
}

/** Has the group's own server make its world, with its mods and its rules, and close as soon as it is there. */
export async function createWorld(launch: ServerLaunch, signal: AbortSignal): Promise<WorldCreation> {
  signal.throwIfAborted()
  let isCreated = false
  const server = new MinecraftServerProcess(launch, ({ kind }) => {
    if (kind !== 'ready' || isCreated) return
    isCreated = true
    void server.stop(SAVE_TIMEOUT_MS)
  })
  const cancel = (): void => void server.stop(SAVE_TIMEOUT_MS)
  signal.addEventListener('abort', cancel, { once: true })
  await server.exited
  signal.removeEventListener('abort', cancel)
  signal.throwIfAborted()
  return { isCreated, failure: server.failure, hasReachedWorld: server.hasReachedWorld }
}
