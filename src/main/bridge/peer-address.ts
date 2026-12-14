// Radmin hands out 26.x.x.x, and Windows lets a program call localhost from any 127.x.x.x: swapping the
// first number carries who is on the other side of the bridge into the server's log.
const RADMIN_PREFIX = /^(::ffff:)?26\./
const UNKNOWN_PEER = '127.255.255.254'
const OWN_GAME = '127.0.0.'

export function sourceAddressFor(peer = ''): string {
  if (!RADMIN_PREFIX.test(peer)) return UNKNOWN_PEER
  const source = peer.replace(RADMIN_PREFIX, '127.')
  return source.startsWith(OWN_GAME) ? UNKNOWN_PEER : source
}

export function peerAddressOf(logged: string): string {
  if (!logged.startsWith('127.') || logged.startsWith(OWN_GAME)) return logged
  return logged.replace(/^127\./, '26.')
}
