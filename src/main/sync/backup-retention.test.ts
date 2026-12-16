import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../../shared/initial-states'
import { backupDate, backupName, backupsToPrune } from './backup-retention'

describe('backupDate', () => {
  it('reads back the date a backup was named with', () => {
    const now = new Date('2026-03-04T05:06:07Z')
    expect(backupDate(backupName(now))).toEqual(now)
    expect(backupDate('2026-01-03-1000')).toBeUndefined()
  })
})

describe('backupsToPrune', () => {
  it('keeps the newest backups up to the limit', () => {
    const names = ['backup-2026-01-03-1000', 'backup-2026-01-01-0900', 'backup-2026-01-04-0800', 'backup-2026-01-02-2300']
    expect(backupsToPrune(names, DEFAULT_SETTINGS.backupLimit)).toEqual(['backup-2026-01-03-1000', 'backup-2026-01-02-2300', 'backup-2026-01-01-0900'])
    expect(backupsToPrune(names, 4)).toEqual([])
  })

  it('orders local backup folders the same way', () => {
    expect(backupsToPrune(['2026-02-01T10-00-00', '2026-01-31T23-59-59'], 1)).toEqual(['2026-01-31T23-59-59'])
  })
})
