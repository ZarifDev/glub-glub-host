import { describe, expect, it } from 'vitest'
import { IpcChannel } from './ipc-channels'

describe('IpcChannel', () => {
  // Electron refuses a second handler on a channel, which only shows when the app starts.
  it('gives every call its own channel', () => {
    const channels = Object.values(IpcChannel)
    expect(new Set(channels).size).toBe(channels.length)
  })
})
