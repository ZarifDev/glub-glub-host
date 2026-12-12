export type ServerFailure = 'port-in-use' | 'out-of-memory' | 'boot-failed'

export type ServerLogEvent =
  | { kind: 'ready' }
  | { kind: 'world-loading' }
  | { kind: 'shutting-down' }
  | { kind: 'all-saved' }
  | { kind: 'saved' }
  | { kind: 'connected'; playerName: string; address: string }
  | { kind: 'joined'; playerName: string }
  | { kind: 'left'; playerName: string }
  | { kind: 'failure'; failure: ServerFailure }

// Anchored right after the log prefix so chat messages ("]: <Bob> ...") never match.
const READY_PATTERN = /\]: Done \(/
const WORLD_LOADING_PATTERN = /\]: Preparing level "/
const SHUTTING_DOWN_PATTERN = /\]: Stopping server$/
// Also printed by "save-all flush", so it only means the end once the shutdown began.
const ALL_SAVED_PATTERN = /\]: ThreadedAnvilChunkStorage: All dimensions are saved$/
const SAVED_PATTERN = /\]: Saved the game$/
const PLAYER_PATTERN = /\]: ([A-Za-z0-9_]{1,16}) (joined|left) the game$/
const CONNECTED_PATTERN = /\]: ([A-Za-z0-9_]{1,16})\[\/(.+):\d+\] logged in with entity id /
const PORT_IN_USE_PATTERN = /FAILED TO BIND TO PORT/
const BOOT_FAILED_PATTERN = /\]: Failed to start the minecraft server$/
const OUT_OF_MEMORY_PATTERN = /OutOfMemoryError|Could not reserve enough space|Invalid maximum heap size/

export function parseServerLine(line: string): ServerLogEvent | undefined {
  if (READY_PATTERN.test(line)) return { kind: 'ready' }
  if (SAVED_PATTERN.test(line)) return { kind: 'saved' }
  if (WORLD_LOADING_PATTERN.test(line)) return { kind: 'world-loading' }
  if (SHUTTING_DOWN_PATTERN.test(line)) return { kind: 'shutting-down' }
  if (ALL_SAVED_PATTERN.test(line)) return { kind: 'all-saved' }
  if (PORT_IN_USE_PATTERN.test(line)) return { kind: 'failure', failure: 'port-in-use' }
  if (OUT_OF_MEMORY_PATTERN.test(line)) return { kind: 'failure', failure: 'out-of-memory' }
  if (BOOT_FAILED_PATTERN.test(line)) return { kind: 'failure', failure: 'boot-failed' }
  const connection = CONNECTED_PATTERN.exec(line)
  if (connection) return { kind: 'connected', playerName: connection[1], address: connection[2] }
  const player = PLAYER_PATTERN.exec(line)
  if (!player) return undefined
  return { kind: player[2] === 'joined' ? 'joined' : 'left', playerName: player[1] }
}
