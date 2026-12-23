import { promisify } from 'node:util'
import { deflate } from 'node:zlib'

const deflateAsync = promisify(deflate)
// The game compressed the chunks already: this only takes out the padding between them, which the fastest level does.
const COMPRESSION = { level: 1 }

export const compress = (content: Buffer): Promise<Buffer> => deflateAsync(content, COMPRESSION)
