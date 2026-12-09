import { describe, expect, it } from 'vitest'
import { backupBranchName } from './backup-branches'

describe('backupBranchName', () => {
  it('names to the second, so a delete and a replace in the same minute do not collide', () => {
    expect(backupBranchName(new Date(Date.UTC(2026, 0, 5, 9, 7, 3)))).toBe('backup-2026-01-05T09-07-03')
  })
})
