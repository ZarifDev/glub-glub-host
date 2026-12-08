import { describe, expect, it } from 'vitest'
import { summarizeNearbyGroups } from './nearby-groups'

const invite = (owner: string, repo: string, radminNetwork = 'rede') => ({ owner, repo, radminNetwork, radminPassword: '' })

describe('summarizeNearbyGroups', () => {
  it('merges announcements of the same repository and prefers the owner', () => {
    const groups = summarizeNearbyGroups([
      { invite: invite('Amigos', 'Mundo', 'velha'), playerName: 'Bia', isOwner: false },
      { invite: invite('amigos', 'mundo', 'nova'), playerName: 'Ana', isOwner: true },
      { invite: invite('outro', 'casa'), playerName: 'Caio', isOwner: false }
    ])
    expect(groups).toEqual([
      { invite: invite('amigos', 'mundo', 'nova'), announcedBy: 'Ana', isOwnerOnline: true },
      { invite: invite('outro', 'casa'), announcedBy: 'Caio', isOwnerOnline: false }
    ])
  })
})
