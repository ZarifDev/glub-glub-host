import { freemem } from 'node:os'
import type { ServerMemory } from '../../../shared/contract'

const BYTES_PER_MEGABYTE = 1024 * 1024
const MIN_CHOSEN_MEMORY_MB = 1024
const MIN_SERVER_MEMORY_MB = 2048
const MAX_SERVER_MEMORY_MB = 8192
const SHARE_OF_PC_MEMORY = 0.5

const totalMemoryMb = (totalMemoryBytes: number): number => Math.floor(totalMemoryBytes / BYTES_PER_MEGABYTE)

/** Whether a chosen amount fits this PC. */
export const isServerMemory = (memoryMb: number, totalMemoryBytes: number): boolean =>
  Number.isInteger(memoryMb) && memoryMb >= MIN_CHOSEN_MEMORY_MB && memoryMb <= totalMemoryMb(totalMemoryBytes)

/** Half the PC's memory, kept between what a server needs and what it can use well. */
export function serverMemoryMb(totalMemoryBytes: number): number {
  const shareMb = Math.floor(totalMemoryMb(totalMemoryBytes) * SHARE_OF_PC_MEMORY)
  return Math.min(Math.max(shareMb, MIN_SERVER_MEMORY_MB), MAX_SERVER_MEMORY_MB)
}

export const describeServerMemory = (totalMemoryBytes: number): ServerMemory => ({
  total: totalMemoryMb(totalMemoryBytes),
  automatic: serverMemoryMb(totalMemoryBytes)
})

/** Logged beside the server's delays: a PC out of memory stalls the game as much as a slow one. */
export const freeMemoryMb = (): number => Math.round(freemem() / BYTES_PER_MEGABYTE)
