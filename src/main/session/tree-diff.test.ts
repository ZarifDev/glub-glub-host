import { describe, expect, it } from 'vitest'
import { isIgnoredPath } from './sync-paths'
import { diffTrees } from './tree-diff'

describe('diffTrees', () => {
  it('lists changed, new and removed paths', () => {
    const source = new Map([
      ['same', { sha: 'a' }],
      ['edited', { sha: 'b' }],
      ['added', { sha: 'c' }]
    ])
    const target = new Map([
      ['same', { sha: 'a' }],
      ['edited', { sha: 'old' }],
      ['gone', { sha: 'd' }]
    ])
    expect(diffTrees(source, target)).toEqual({ changed: ['edited', 'added'], removed: ['gone'] })
  })
})

describe('isIgnoredPath', () => {
  it('skips runtime files but keeps the world', () => {
    expect(isIgnoredPath('server.jar')).toBe(true)
    expect(isIgnoredPath('logs/latest.log')).toBe(true)
    expect(isIgnoredPath('world/session.lock')).toBe(true)
    expect(isIgnoredPath('world/level.dat.download')).toBe(true)
    expect(isIgnoredPath('world/level.dat')).toBe(false)
    expect(isIgnoredPath('world/logs/x')).toBe(false)
    expect(isIgnoredPath('server.properties')).toBe(false)
  })
})
