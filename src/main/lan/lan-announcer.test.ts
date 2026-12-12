import { describe, expect, it } from 'vitest'
import { lanAnnouncement } from './lan-announcer'

describe('LAN announcement', () => {
  it('uses the words the game looks for', () => {
    expect(lanAnnouncement('Xerex', 25565)).toBe('[MOTD]Xerex[/MOTD][AD]25565[/AD]')
  })
})
