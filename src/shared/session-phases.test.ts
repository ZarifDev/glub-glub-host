import { describe, expect, it } from 'vitest'
import { describeServerActivity } from './session-phases'

describe('server activity', () => {
  it('is open while this PC or another hosts', () => {
    expect(describeServerActivity({ phase: 'hosting' }, 'up-to-date')).toBe('open')
    expect(describeServerActivity({ phase: 'remote-host' }, 'up-to-date')).toBe('open')
  })

  it('shows a transfer over an open server', () => {
    expect(describeServerActivity({ phase: 'hosting' }, 'uploading')).toBe('transferring')
    expect(describeServerActivity({ phase: 'saving' }, 'up-to-date')).toBe('transferring')
  })

  it('keeps opening and stopping visible over simultaneous transfers', () => {
    expect(describeServerActivity({ phase: 'checking' }, 'up-to-date')).toBe('starting')
    expect(describeServerActivity({ phase: 'downloading' }, 'downloading')).toBe('transferring')
    expect(describeServerActivity({ phase: 'starting' }, 'up-to-date')).toBe('starting')
    expect(describeServerActivity({ phase: 'stopping' }, 'uploading')).toBe('stopping')
    expect(describeServerActivity({ phase: 'remote-host', isHostStarting: true }, 'checking')).toBe('starting')
  })

  it('is closed when nothing runs or moves', () => {
    expect(describeServerActivity({ phase: 'idle' }, 'up-to-date')).toBe('closed')
    expect(describeServerActivity({ phase: 'error' }, 'checking')).toBe('error')
    expect(describeServerActivity({ phase: 'saving', isBackingUp: true }, 'checking')).toBe('backup')
  })

  it('uses the saved availability only while looking for the host', () => {
    expect(describeServerActivity({ phase: 'idle', isLookingForHost: true, lastKnownAvailability: 'open' }, 'checking')).toBe('open')
    expect(describeServerActivity({ phase: 'idle', isLookingForHost: true }, 'checking')).toBe('looking')
    expect(describeServerActivity({ phase: 'idle', lastKnownAvailability: 'open' }, 'up-to-date')).toBe('closed')
  })

  it('does not show a green dot for a failed lookup or an unresponsive remote host', () => {
    expect(describeServerActivity({ phase: 'idle', isHostStatusUnavailable: true, lastKnownAvailability: 'open' }, 'checking')).toBe('unreachable')
    expect(describeServerActivity({ phase: 'remote-host', isHostReachable: false, advertisedActivity: 'open' }, 'checking')).toBe('unreachable')
    expect(describeServerActivity({ phase: 'remote-host', advertisedActivity: 'stopping' }, 'checking')).toBe('stopping')
  })
})
