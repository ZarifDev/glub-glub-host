import { describe, expect, it } from 'vitest'
import { summarizeGroupActivity, summarizeNearbyGroups } from './nearby-groups'

const repo = (owner: string, name: string) => ({ owner, name })

describe('summarizeGroupActivity', () => {
  it('keeps live activity and players separate by repository', () => {
    const first = repo('amigos', 'mundo')
    const second = repo('outro', 'casa')
    const member = { radminNetwork: 'rede', playerName: 'Bia', isOwner: false }
    expect(summarizeGroupActivity([
      { ...member, repo: first, login: 'bia', activity: 'open', loginsInGame: ['bia'] },
      { ...member, repo: first },
      { ...member, repo: second, activity: 'starting' }
    ])).toEqual([
      { repo: first, activity: 'open', hostLogin: 'bia', loginsInGame: ['bia'] },
      { repo: second, activity: 'starting', loginsInGame: [] }
    ])
  })
})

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
