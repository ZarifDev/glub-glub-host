import type { ZipSource } from './zip-entry'

const PIECE_TIMEOUT_MS = 30_000
const PARTIAL_CONTENT = 206

/** A zip where it is kept, of which only the pieces asked for are downloaded. */
export function remoteZip(address: string | Request, size: number, signal: AbortSignal): ZipSource {
  return {
    size,
    async read(position, length) {
      const request = new Request(address, { signal: AbortSignal.any([signal, AbortSignal.timeout(PIECE_TIMEOUT_MS)]) })
      request.headers.set('Range', `bytes=${position}-${position + length - 1}`)
      const response = await fetch(request)
      if (response.status !== PARTIAL_CONTENT) {
        await response.body?.cancel()
        throw new Error(`Pedaço respondeu ${response.status}`)
      }
      const piece = Buffer.from(await response.arrayBuffer())
      if (piece.length !== length) throw new Error('Pedaço incompleto')
      return piece
    }
  }
}
