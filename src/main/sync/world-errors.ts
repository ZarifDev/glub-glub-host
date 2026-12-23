import { BranchMovedError } from '../group-storage/group-storage'
import { isWorldOpen } from '../world/world-lock'

const WORLD_MISSING_MESSAGE = 'Mundo não encontrado na pasta do Minecraft'
/** A game is writing the world: it is sent once closed. */
const WORLD_STILL_OPEN_MESSAGE = 'Feche o mundo no Minecraft'

export class WorldStillOpenError extends Error {
  constructor() {
    super(WORLD_STILL_OPEN_MESSAGE)
  }
}

/** The local world lost its level.dat (deleted, moved or a new saves folder): sending it would erase the real one. */
export class WorldMissingError extends Error {
  constructor() {
    super(WORLD_MISSING_MESSAGE)
  }
}

/** Retrying never helps: the remote moved on, or there is no local world to send. */
export const isUnsendableWorld = (error: unknown): boolean => error instanceof BranchMovedError || error instanceof WorldMissingError

export async function assertWorldClosed(worldDir: string): Promise<void> {
  if (await isWorldOpen(worldDir)) throw new WorldStillOpenError()
}
