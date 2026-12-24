import type { GroupSettings } from '../../../shared/contract'
import { resolveNewWorld, type NewWorld } from '../../../shared/new-world'
import { isInVersionRange } from '../../mods/version-range'

/** From here on each kind of world has a name of its own, as blocks do. */
const NAMED_TYPES_RANGE = '[1.19,)'
const NAMED_TYPES: Record<NewWorld['type'], string> = { normal: 'minecraft:normal', flat: 'minecraft:flat', 'large-biomes': 'minecraft:large_biomes', amplified: 'minecraft:amplified' }
const OLD_TYPES: Record<NewWorld['type'], string> = { normal: 'default', flat: 'flat', 'large-biomes': 'largeBiomes', amplified: 'amplified' }

/** Read by the game only when there is no world yet. A group from before these choices leaves its file as it is. */
export function newWorldProperties({ serverOptions, minecraftVersion }: Pick<GroupSettings, 'serverOptions' | 'minecraftVersion'>): Record<string, string> {
  if (!serverOptions?.newWorld) return {}
  const { gameMode, difficulty, type, seed, hasStructures, isHardcore } = resolveNewWorld(serverOptions.newWorld)
  return {
    gamemode: gameMode,
    difficulty,
    'level-type': (isInVersionRange(minecraftVersion, NAMED_TYPES_RANGE) ? NAMED_TYPES : OLD_TYPES)[type],
    'level-seed': seed,
    'generate-structures': String(hasStructures),
    hardcore: String(isHardcore)
  }
}
