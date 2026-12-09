import { describe, expect, it } from 'vitest'
import { conflictCopyName } from './conflict-copy'

describe('conflictCopyName', () => {
  it('names the copy after the world and the local date, without characters Windows refuses', () => {
    const name = conflictCopyName('Amigos', new Date(2026, 0, 5, 9, 7))
    expect(name).toBe('Amigos (cópia 2026-01-05 09h07)')
    expect(name).not.toMatch(/[<>:"/\|?*]/)
  })
})
