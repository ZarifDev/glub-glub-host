import { describe, expect, it } from 'vitest'
import { backupBranchName } from './backup-branches'

describe('backupBranchName', () => {
  it('uses the local date and time with zero padding', () => {
    expect(backupBranchName(new Date(2026, 0, 5, 9, 7))).toBe('backup-2026-01-05-0907')
    expect(backupBranchName(new Date(2026, 11, 28, 23, 59))).toBe('backup-2026-12-28-2359')
  })
})
