import { describe, expect, it } from 'vitest'
import { isIgnoredPath } from './sync-paths'
import { findChanged, findRemoved } from './tree-diff'

describe('tree diff', () => {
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
    expect(findChanged(source, target)).toEqual(['edited', 'added'])
    expect(findRemoved(source, target)).toEqual(['gone'])
  })
})

describe('isIgnoredPath', () => {
  it('skips runtime and app files but keeps the world', () => {
    expect(isIgnoredPath('server.jar')).toBe(true)
    expect(isIgnoredPath('logs/latest.log')).toBe(true)
    expect(isIgnoredPath('.glub-glub-host/sync-state.json')).toBe(true)
    expect(isIgnoredPath('world/session.lock')).toBe(true)
    expect(isIgnoredPath('world/level.dat.partial')).toBe(true)
    expect(isIgnoredPath('world/level.dat')).toBe(false)
    expect(isIgnoredPath('world/logs/x')).toBe(false)
    expect(isIgnoredPath('server.properties')).toBe(false)
    expect(isIgnoredPath('local/linggango_tweaks/templates/village.nbt')).toBe(true)
    expect(isIgnoredPath('world/players/data/affc3b7e-4bf8-404a-bcc5-123456789012.dat')).toBe(false)
    expect(isIgnoredPath('world/players/data/affc3b7e-4bf8-404a-bcc5-3c180e995833-829471.dat')).toBe(true)
  })

  it('never lets a name written by another member leave the world', () => {
    for (const path of ['world/..\\..\\mods\\run.jar', 'world/../../run.jar', 'world//x', 'world/a:b']) expect(isIgnoredPath(path)).toBe(true)
  })
})
