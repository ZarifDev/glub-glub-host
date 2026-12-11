import { describe, expect, it } from 'vitest'
import { describeServerActivity } from './session-phases'

describe('server activity', () => {
  it('is open while this PC or another hosts', () => {
    expect(describeServerActivity('hosting', 'up-to-date')).toBe('open')
    expect(describeServerActivity('remote-host', 'up-to-date')).toBe('open')
  })

  it('shows a transfer over an open server', () => {
    expect(describeServerActivity('hosting', 'uploading')).toBe('transferring')
    expect(describeServerActivity('downloading', 'checking')).toBe('transferring')
    expect(describeServerActivity('saving', 'up-to-date')).toBe('transferring')
  })

  it('is closed when nothing runs or moves', () => {
    expect(describeServerActivity('idle', 'up-to-date')).toBe('closed')
    expect(describeServerActivity('error', 'checking')).toBe('closed')
  })
})
