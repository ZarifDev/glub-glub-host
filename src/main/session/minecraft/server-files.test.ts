import { describe, expect, it } from 'vitest'
import { withServerProperty } from './server-files'

describe('withServerProperty', () => {
  it('replaces an existing value and appends a missing one', () => {
    expect(withServerProperty('motd=Oi\nserver-port=25570\n', 'server-port', '25565')).toBe('motd=Oi\nserver-port=25565\n')
    expect(withServerProperty('motd=Oi', 'server-ip', '')).toBe('motd=Oi\nserver-ip=\n')
  })
})
