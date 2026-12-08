import { describe, expect, it } from 'vitest'
import { ExpiringEntries } from './expiring-entries'

describe('ExpiringEntries', () => {
  it('drops entries not refreshed within the lifetime', () => {
    let now = 0
    const entries = new ExpiringEntries<string>(15_000, () => now)
    entries.set('ana', 'Ana')
    entries.set('bia', 'Bia')
    now = 10_000
    entries.set('bia', 'Bia')
    now = 15_000
    expect(entries.values()).toEqual(['Ana', 'Bia'])
    now = 15_001
    expect(entries.values()).toEqual(['Bia'])
    expect(entries.get('ana')).toBeUndefined()
    now = 25_001
    expect(entries.values()).toEqual([])
  })
})
