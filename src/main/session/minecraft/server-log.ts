export type ServerFailure = 'port-in-use' | 'out-of-memory' | 'boot-failed'

export type ServerLogEvent =
  | { kind: 'tick-delay'; millis: number; ticks: number }
  | { kind: 'ready' }
  | { kind: 'world-loading' }
  | { kind: 'shutting-down' }
  | { kind: 'all-saved' }
  | { kind: 'saved' }
  | { kind: 'lan-failed' }
  | { kind: 'game-window' }
  | { kind: 'relayed'; address: string }
  | { kind: 'connected'; playerName: string; address: string }
  | { kind: 'joined'; playerName: string }
  | { kind: 'left'; playerName: string }
  | { kind: 'failure'; failure: ServerFailure }

// Matched right after the first "]: ", the log's own, so nothing typed in chat can pass for a server message.
const serverMessage = (message: RegExp): RegExp => new RegExp(`^(?:(?!\\]: ).)*\\]: ${message.source}`)

const READY_PATTERN = serverMessage(/Done \(/)
const WORLD_LOADING_PATTERN = serverMessage(/Preparing level "/)
const SHUTTING_DOWN_PATTERN = serverMessage(/Stopping server$/)
// Also printed by "save-all flush", so it only means the end once the shutdown began.
const ALL_SAVED_PATTERN = serverMessage(/ThreadedAnvilChunkStorage: All dimensions are saved$/)
const SAVED_PATTERN = serverMessage(/Saved the game$/)
const PLAYER_PATTERN = serverMessage(/([A-Za-z0-9_]{1,16}) (joined|left) the game$/)
// Through the relay the address is netty's "QuicStreamAddress{streamId=N}", with no slash and no port. A LAN host's
// own "local:" login is not a connection. An IPv6 address is logged in brackets, which are not part of it.
const CONNECTED_PATTERN = serverMessage(/([A-Za-z0-9_]{1,16})\[(?!local:)\/?\[?(.+?)\]?(?::\d+)?\] logged in with entity id /)
const RELAYED_PATTERN = serverMessage(/Domain assigned: ([A-Za-z0-9.-]+)$/)
const PORT_IN_USE_PATTERN = /FAILED TO BIND TO PORT/
const BOOT_FAILED_PATTERN = serverMessage(/Failed to start the minecraft server$/)
const TICK_DELAY_PATTERN = /^\[[^\]]+\] \[Server thread\/WARN\](?: \[[^\]]+\])?: Can't keep up! Is the server overloaded\? Running (\d+)ms or (\d+) ticks behind\s*$/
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
  const delay = TICK_DELAY_PATTERN.exec(line)
  if (delay) return { kind: 'tick-delay', millis: Number(delay[1]), ticks: Number(delay[2]) }
  const relay = RELAYED_PATTERN.exec(line)
  if (relay) return { kind: 'relayed', address: relay[1] }
  const connection = CONNECTED_PATTERN.exec(line)
  if (connection) return { kind: 'connected', playerName: connection[1], address: connection[2] }
  const player = PLAYER_PATTERN.exec(line)
  if (!player) return undefined
  return { kind: player[2] === 'joined' ? 'joined' : 'left', playerName: player[1] }
}
