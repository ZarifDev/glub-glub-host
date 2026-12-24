import { describe, expect, it } from 'vitest'
import { decideSync, type SyncFacts } from './sync-decision'

const inSync: SyncFacts = { hasLocalWorld: true, hasRemoteWorld: true, isLocalChanged: false, isRemoteMoved: false, isRemoteWorldChanged: false }

describe('decideSync', () => {
  it('does nothing when both sides are still the synced state', () => {
    expect(decideSync(inSync)).toBe('none')
  })

  it('downloads when only the remote moved', () => {
    expect(decideSync({ ...inSync, isRemoteMoved: true, isRemoteWorldChanged: true })).toBe('download')
    expect(decideSync({ ...inSync, isRemoteMoved: true })).toBe('download')
  })

  it('uploads a local change when the remote world is untouched, even if settings moved the branch', () => {
    expect(decideSync({ ...inSync, isLocalChanged: true })).toBe('upload')
    expect(decideSync({ ...inSync, isLocalChanged: true, isRemoteMoved: true })).toBe('upload')
  })

  it('keeps a copy when both sides changed the world', () => {
    expect(decideSync({ ...inSync, isLocalChanged: true, isRemoteMoved: true, isRemoteWorldChanged: true })).toBe('replace-changed')
  })

  it('downloads the group files even when there is no world yet', () => {
    expect(decideSync({ ...inSync, hasLocalWorld: false, hasRemoteWorld: false, isRemoteMoved: true })).toBe('download')
  })

  it('never uploads a missing local world', () => {
    expect(decideSync({ ...inSync, hasLocalWorld: false, isLocalChanged: true })).toBe('download')
    expect(decideSync({ ...inSync, hasLocalWorld: false, hasRemoteWorld: false, isLocalChanged: true })).toBe('none')
  })
})
