import { join } from 'node:path'
import { readFileIfExists, writeFileAtomic } from '../../storage/stored-file'

const CONFIG_PATH = join('config', 'servercore', 'config.yml')

/**
 * Keeps ServerCore's automatic control off, as the pack ships it. It cuts mobs and distances once a tick passes
 * 40 ms, still a full 20 TPS, so every boss fight played smaller. Earlier versions of the app turned it on.
 */
export function withoutDynamicDistances(config: string): string {
  return config.replace(/(^dynamic:\s*(?:#.*\s*)*enabled: )true/m, '$1false')
}

export async function untuneServerCore(serverDir: string): Promise<void> {
  const path = join(serverDir, CONFIG_PATH)
  const config = (await readFileIfExists(path))?.toString('utf8')
  if (config === undefined) return
  const untuned = withoutDynamicDistances(config)
  if (untuned !== config) await writeFileAtomic(path, untuned)
}
