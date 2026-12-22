import { describe, expect, it } from 'vitest'
import type { SessionStatus } from '../../../../shared/contract'
import { describeServerHero, offeredRecovery } from './describe-server-hero'

const idle: SessionStatus = { phase: 'idle', players: [], loginsInGame: [] }

describe('describeServerHero', () => {
  it('offers no second button to open a stopped server, but keeps the one that sends a stuck world', () => {
    expect(offeredRecovery({ ...idle, phase: 'error', recovery: 'retry' })).toBeUndefined()
    expect(offeredRecovery({ ...idle, phase: 'error', recovery: 'choose-minecraft-folder' })).toBe('choose-minecraft-folder')
    expect(offeredRecovery({ ...idle, phase: 'saving', recovery: 'retry' })).toBe('retry')
  })

  it('keeps error and lookup status feedback when their gradients are enabled', () => {
    expect(describeServerHero(idle, { phase: 'retrying' }, 'Pasta do Minecraft não encontrada')).toMatchObject({
      appearance: 'stopping', isStopped: false, tone: 'danger', feedback: 'Pasta do Minecraft não encontrada'
    })
    expect(describeServerHero({ ...idle, phase: 'error' }, { phase: 'disabled' }).glowState).toBe('error')
    expect(describeServerHero({ ...idle, isHostStatusUnavailable: true }, { phase: 'disabled' }).glowState).toBe('unavailable')
  })

  it('uses the open appearance with host and players despite a stale sync status', () => {
    const host = { login: 'ana', playerName: 'Ana', radminIp: '26.1.2.3', heartbeatAt: '', hasUnsentWorld: false }
    expect(describeServerHero({ ...idle, phase: 'hosting', players: ['Ana'], host }, { phase: 'downloading' })).toMatchObject({
      appearance: 'open', feedback: 'Aberto por Ana', players: 1, showsProgress: false
    })
  })

  it('uses the transfer appearance with progress for local downloads and background sync', () => {
    const progress = { doneBytes: 1, totalBytes: 2 }
    expect(describeServerHero({ ...idle, phase: 'downloading', progress }, { phase: 'disabled' })).toMatchObject({
      appearance: 'transfer', showsProgress: true, fraction: 0.5
    })
    expect(describeServerHero(idle, { phase: 'downloading', progress })).toMatchObject({
      appearance: 'transfer', showsProgress: true, fraction: 0.5
    })
  })

  it('distinguishes a backup on disk from world transfer and remote upload', () => {
    expect(describeServerHero({ ...idle, phase: 'saving', isBackingUp: true }, { phase: 'disabled' })).toMatchObject({
      glowState: 'backup', showsProgress: false, icon: { iconName: 'floppy-disk' }
    })
    expect(describeServerHero({ ...idle, phase: 'remote-host', advertisedActivity: 'transferring' }, { phase: 'disabled' })).toMatchObject({
      glowState: 'uploading', icon: { iconName: 'cloud-arrow-up' }
    })
  })

  it('uses the stopping appearance for local and remote servers', () => {
    expect(describeServerHero({ ...idle, phase: 'stopping' }, { phase: 'uploading' })).toMatchObject({
      appearance: 'stopping', feedback: 'Parando', isSpinning: true
    })
    expect(describeServerHero({
      ...idle, phase: 'remote-host', advertisedActivity: 'stopping', isLookingForHost: true, lastKnownAvailability: 'open'
    }, { phase: 'disabled' })).toMatchObject({ appearance: 'stopping', feedback: 'Parando', players: undefined })
  })

  it.each([
    { phase: 'checking' },
    { phase: 'starting' },
    { phase: 'remote-host', advertisedActivity: 'starting' }
  ] as const)('shows startup without transfer progress for $phase', (status) => {
    expect(describeServerHero({ ...idle, ...status }, { phase: 'disabled' })).toMatchObject({
      appearance: 'starting', feedback: expect.stringMatching(/abrindo (o )?servidor/i), isSpinning: true, showsProgress: false
    })
  })
})
