import { describe, expect, it } from 'vitest'
import { serverMemoryMb } from './memory-budget'

const gigabytes = (amount: number): number => amount * 1024 ** 3

describe('serverMemoryMb', () => {
  it('uses half of the PC memory within bounds', () => {
    expect(serverMemoryMb(gigabytes(2))).toBe(2048)
    expect(serverMemoryMb(gigabytes(8))).toBe(4096)
    expect(serverMemoryMb(gigabytes(12))).toBe(6144)
    expect(serverMemoryMb(gigabytes(32))).toBe(8192)
  })
})
