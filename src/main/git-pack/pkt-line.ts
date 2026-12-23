const LENGTH_DIGITS = 4
const HEX_RADIX = 16
const LINE_LENGTH = /^[\da-f]{4}$/
const MALFORMED_MESSAGE = 'Resposta do Git ilegível'

export const FLUSH = Buffer.from('0000')

/** Git's framing: each line says how long it is, in four hex digits that count themselves. */
export function encodeLine(line: string): Buffer {
  const content = Buffer.from(line)
  return Buffer.concat([Buffer.from((content.length + LENGTH_DIGITS).toString(HEX_RADIX).padStart(LENGTH_DIGITS, '0')), content])
}

/** The lines of an answer, without the marks that only separate them. */
export function decodeLines(answer: Buffer): string[] {
  const lines: string[] = []
  for (let start = 0; start < answer.length; ) {
    const digits = answer.toString('latin1', start, start + LENGTH_DIGITS)
    if (!LINE_LENGTH.test(digits)) throw new Error(MALFORMED_MESSAGE)
    const end = start + Math.max(Number.parseInt(digits, HEX_RADIX), LENGTH_DIGITS)
    if (end > answer.length) throw new Error(MALFORMED_MESSAGE)
    if (end > start + LENGTH_DIGITS) lines.push(answer.toString('utf8', start + LENGTH_DIGITS, end).trim())
    start = end
  }
  return lines
}
