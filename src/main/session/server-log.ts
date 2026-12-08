export type ServerLogEvent =
  | { kind: 'ready' }
  | { kind: 'saved' }
  | { kind: 'joined'; playerName: string }
  | { kind: 'left'; playerName: string }

// Anchored right after the log prefix so chat messages ("]: <Bob> ...") never match.
const READY_PATTERN = /\]: Done \(/
const SAVED_PATTERN = /\]: Saved the game$/
const PLAYER_PATTERN = /\]: ([A-Za-z0-9_]{1,16}) (joined|left) the game$/

export function parseServerLine(line: string): ServerLogEvent | undefined {
  if (READY_PATTERN.test(line)) return { kind: 'ready' }
  if (SAVED_PATTERN.test(line)) return { kind: 'saved' }
  const player = PLAYER_PATTERN.exec(line)
  if (!player) return undefined
  return { kind: player[2] === 'joined' ? 'joined' : 'left', playerName: player[1] }
}
