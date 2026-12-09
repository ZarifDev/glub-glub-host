import { describe, expect, it } from 'vitest'
import { migrateLegacyGroup } from './legacy-profile'

const legacyGroup = { owner: 'ana', name: 'mundo' }

describe('migrateLegacyGroup', () => {
  it('turns the single group into the active one', () => {
    expect(migrateLegacyGroup({ group: legacyGroup })).toEqual({ groups: [legacyGroup], activeGroup: legacyGroup })
  })

  it('keeps a profile that already has the list', () => {
    const groups = [legacyGroup]
    expect(migrateLegacyGroup({ groups, activeGroup: legacyGroup })).toEqual({ groups, activeGroup: legacyGroup })
  })

  it('starts empty without any group', () => {
    expect(migrateLegacyGroup({})).toEqual({ groups: [] })
  })
})
