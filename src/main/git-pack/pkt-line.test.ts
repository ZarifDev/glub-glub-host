import { expect, it } from 'vitest'
import { decodeLines, encodeLine, FLUSH } from './pkt-line'

it('reads back the lines it writes, accents included', () => {
  const answer = Buffer.concat([encodeLine('unpack ok\n'), encodeLine('ng refs/heads/main não\n'), FLUSH])
  expect(answer.toString('latin1', 0, 4)).toBe('000e')
  expect(decodeLines(answer)).toEqual(['unpack ok', 'ng refs/heads/main não'])
})

it('refuses an answer that is not git\'s or was cut', () => {
  expect(() => decodeLines(Buffer.from('<html>'))).toThrow()
  expect(() => decodeLines(encodeLine('unpack ok').subarray(0, -2))).toThrow()
})
