const GAME_MODES = ['survival', 'creative', 'adventure'] as const
const DIFFICULTIES = ['peaceful', 'easy', 'normal', 'hard'] as const
const WORLD_TYPES = ['normal', 'flat', 'large-biomes', 'amplified'] as const
export const MAX_SEED_LENGTH = 100

/** How a world is made. Once it exists, it is the world itself that says. */
export interface NewWorld {
  gameMode: (typeof GAME_MODES)[number]
  difficulty: (typeof DIFFICULTIES)[number]
  type: (typeof WORLD_TYPES)[number]
  /** Empty lets the game draw one. */
  seed: string
  hasStructures: boolean
  isHardcore: boolean
}

export const DEFAULT_NEW_WORLD: NewWorld = { gameMode: 'survival', difficulty: 'normal', type: 'normal', seed: '', hasStructures: true, isHardcore: false }

const known = <T extends string>(values: readonly T[], value: unknown, fallback: T): T => values.find((candidate) => candidate === value) ?? fallback

/** On one line, as the game's own field takes it: a line break would write another setting. */
const cleanSeed = (seed: unknown): string => (typeof seed === 'string' ? seed.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').trim().slice(0, MAX_SEED_LENGTH) : '')

/** Written by whoever can push to the group, so only what the game takes gets through. */
export function resolveNewWorld(chosen: Partial<NewWorld> | undefined): NewWorld {
  const isHardcore = chosen?.isHardcore === true
  return {
    gameMode: known(GAME_MODES, chosen?.gameMode, DEFAULT_NEW_WORLD.gameMode),
    // The game has no other for it.
    difficulty: isHardcore ? 'hard' : known(DIFFICULTIES, chosen?.difficulty, DEFAULT_NEW_WORLD.difficulty),
    type: known(WORLD_TYPES, chosen?.type, DEFAULT_NEW_WORLD.type),
    seed: cleanSeed(chosen?.seed),
    hasStructures: chosen?.hasStructures !== false,
    isHardcore
  }
}
