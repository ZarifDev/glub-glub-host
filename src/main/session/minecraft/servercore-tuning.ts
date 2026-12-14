import { join } from 'node:path'
import type { ServerOptions } from '../../../shared/contract'
import { MIN_CHUNK_DISTANCE } from '../../../shared/initial-states'
import { readFileIfExists, writeFileAtomic } from '../../storage/stored-file'

/** ServerCore writes it on the first run of a pack that has the mod, so it is tuned from the second on. */
const CONFIG_PATH = join('config', 'servercore', 'config.yml')

type ChunkDistances = Pick<ServerOptions, 'viewDistance' | 'simulationDistance'>

/**
 * Turns on ServerCore's own control, which shortens distances while the server is slow and gives them back after.
 * Its ceilings are the group's distances: with its own it would raise them past what was chosen.
 */
export function withDynamicDistances(config: string, { viewDistance, simulationDistance }: ChunkDistances): string {
  const ceilings = { VIEW_DISTANCE: viewDistance, SIMULATION_DISTANCE: simulationDistance, CHUNK_TICK_DISTANCE: simulationDistance }
  const enabled = config.replace(/(^dynamic:[^]*?\benabled: )false/m, '$1true')
  return Object.entries(ceilings).reduce((text, [setting, ceiling]) => {
    const limits = new RegExp(`(setting: '${setting}'\\s+max: )\\d+(\\s+min: )\\d+`)
    return text.replace(limits, `$1${ceiling}$2${MIN_CHUNK_DISTANCE}`)
  }, enabled)
}

export async function tuneServerCore(serverDir: string, distances: ChunkDistances): Promise<void> {
  const path = join(serverDir, CONFIG_PATH)
  const config = (await readFileIfExists(path))?.toString('utf8')
  if (config === undefined) return
  const tuned = withDynamicDistances(config, distances)
  if (tuned !== config) await writeFileAtomic(path, tuned)
}
