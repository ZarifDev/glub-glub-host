import { describe, expect, it } from 'vitest'
import { isServerMemory, serverMemoryMb } from './memory-budget'

const gigabytes = (amount: number): number => amount * 1024 ** 3

describe('serverMemoryMb', () => {
  it('uses half of the PC memory within bounds', () => {
    expect(serverMemoryMb(gigabytes(2))).toBe(2048)
    expect(serverMemoryMb(gigabytes(8))).toBe(4096)
    expect(serverMemoryMb(gigabytes(12))).toBe(6144)
    expect(serverMemoryMb(gigabytes(32))).toBe(8192)
  })
})

it.each([[1024, true], [8192, true], [8193, false], [512, false], [2048.5, false], [Number.NaN, false]])('takes only memory this PC has (%s)', (memoryMb, expected) => {
  expect(isServerMemory(memoryMb, 8 * 1024 ** 3)).toBe(expected)
})
