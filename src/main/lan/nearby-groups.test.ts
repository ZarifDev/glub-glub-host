import { describe, expect, it } from 'vitest'
import { summarizeNearbyGroups } from './nearby-groups'

const repo = (owner: string, name: string) => ({ owner, name })

describe('summarizeNearbyGroups', () => {
  it('merges announcements of the same repository and prefers the owner', () => {
    const groups = summarizeNearbyGroups([
      { repo: repo('Amigos', 'Mundo'), radminNetwork: 'velha', playerName: 'Bia', isOwner: false },
      { repo: repo('amigos', 'mundo'), radminNetwork: 'nova', playerName: 'Ana', isOwner: true },
      { repo: repo('outro', 'casa'), radminNetwork: 'rede', playerName: 'Caio', isOwner: false }
    ])
    expect(groups).toEqual([
      { repo: repo('amigos', 'mundo'), radminNetwork: 'nova', announcedBy: 'Ana', isOwnerOnline: true },
      { repo: repo('outro', 'casa'), radminNetwork: 'rede', announcedBy: 'Caio', isOwnerOnline: false }
    ])
  })
})
