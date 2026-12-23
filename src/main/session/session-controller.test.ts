import { describe, expect, it, vi } from 'vitest'
import type { SessionStatus, SyncStatus } from '../../shared/contract'
import { EMPTY_PROFILE, IDLE_SESSION_STATUS } from '../../shared/initial-states'
import type { PlaySession } from './play-session'
import { SessionController, type Membership, type SessionPublishers } from './session-controller'

describe('switching servers', () => {
  it('restores the close action before checking the host again', () => {
    const account = { login: 'ana', avatarUrl: '' }
    const profile = { ...EMPTY_PROFILE, account }
    const membership = (name: string): Membership => ({
      profile,
      account,
      credentials: { token: 'token', onUnauthorized: vi.fn() },
      group: { owner: 'ana', name, radminNetwork: 'rede', radminPassword: '' }
    })
    const first = membership('mundo')
    const second = membership('casa')
    let publishers: SessionPublishers | undefined
    const publishStatus = vi.fn<(status: SessionStatus) => void>()
    const publishSyncStatus = vi.fn<(status: SyncStatus) => void>()
    const controller = new SessionController({
      availability: { read: vi.fn(async () => undefined), save: vi.fn(async () => undefined) },
      publishStatus,
      publishSyncStatus,
      createSession: (_membership, current) => {
        publishers = current
        return { isBusy: false, open: vi.fn(), close: vi.fn() } as unknown as PlaySession
      }
    })

    const host = { login: 'bia', playerName: 'Bia', radminIp: '26.1.2.3', acceptsClose: true, hasUnsentWorld: false, heartbeatAt: '' }
    controller.observeRemoteActivity(first.group)({
      lock: { ...host, tunnel: { host: '127.0.0.1', port: 25566, key: 'bridge-key' } },
      players: ['Bia'], isReachable: true, isStarting: false
    })
    const staleObservation = controller.observeRemoteActivity(first.group)
    controller.attach(first)
    controller.attach(second)
    const publicationsBeforeStaleObservation = publishStatus.mock.calls.length
    staleObservation()
    expect(publishStatus).toHaveBeenCalledTimes(publicationsBeforeStaleObservation)

    controller.attach(first)
    expect(publishStatus.mock.lastCall?.[0]).toMatchObject({
      phase: 'remote-host', isLookingForHost: true, lastKnownCloseAction: 'close', host, players: ['Bia']
    })
    expect(publishStatus.mock.lastCall?.[0].host?.tunnel).toBeUndefined()
    expect(controller.isRemoteHostPresent).toBe(false)
    publishers?.publishStatus({
      ...IDLE_SESSION_STATUS,
      phase: 'remote-host',
      host
    })
    publishers?.publishSyncStatus({ phase: 'up-to-date' })
    publishers?.publishSyncStatus({ phase: 'uploading' })
    controller.attach(second)
    expect(publishStatus.mock.lastCall?.[0].lastKnownCloseAction).toBeUndefined()
    const secondRepo = { owner: second.group.owner, name: second.group.name }
    expect(publishSyncStatus.mock.lastCall?.[0]).toMatchObject({ repo: secondRepo, phase: 'checking' })
    controller.attach(first)
    const firstRepo = { owner: first.group.owner, name: first.group.name }
    expect(publishStatus.mock.lastCall?.[0]).toMatchObject({
      repo: firstRepo,
      phase: 'remote-host',
      isLookingForHost: true,
      lastKnownAvailability: 'open',
      lastKnownCloseAction: 'close',
      lastKnownAddress: '26.1.2.3'
    })
    expect(publishSyncStatus.mock.lastCall?.[0]).toMatchObject({ repo: firstRepo, phase: 'up-to-date', isRefreshing: true })
    publishers?.publishStatus({ ...IDLE_SESSION_STATUS, isHostStatusUnavailable: true })
    expect(publishStatus.mock.lastCall?.[0]).toMatchObject({
      isLookingForHost: false,
      isHostStatusUnavailable: true,
      lastKnownAvailability: 'open',
      lastKnownCloseAction: 'close'
    })
    publishers?.publishStatus(IDLE_SESSION_STATUS)
    expect(publishStatus.mock.lastCall?.[0].isHostStatusUnavailable).toBeUndefined()
  })

  it('hands out the saved state of every server before one is chosen', async () => {
    const publishStatus = vi.fn<(status: SessionStatus) => void>()
    const read = vi.fn(async ({ name }: { name: string }) => (name === 'mundo' ? { availability: 'open' as const } : undefined))
    const controller = new SessionController({
      availability: { read, save: vi.fn(async () => undefined) },
      publishStatus,
      publishSyncStatus: vi.fn(),
      createSession: () => ({ isBusy: false, open: vi.fn(), close: vi.fn() }) as unknown as PlaySession
    })
    const saved = { owner: 'ana', name: 'mundo' }
    await controller.restoreAvailability([saved, { owner: 'ana', name: 'novo' }])
    expect(publishStatus).toHaveBeenCalledOnce()
    expect(publishStatus.mock.lastCall?.[0]).toMatchObject({ repo: saved, isLookingForHost: true, lastKnownAvailability: 'open' })

    const account = { login: 'ana', avatarUrl: '' }
    controller.attach({
      profile: { ...EMPTY_PROFILE, account }, account,
      credentials: { token: 'token', onUnauthorized: vi.fn() },
      group: { ...saved, radminNetwork: 'rede', radminPassword: '' }
    })
    for (const [status] of publishStatus.mock.calls) expect(status.lastKnownAvailability).toBe('open')
  })

  it('keeps a local error visible after switching away and finding no remote host', () => {
    const account = { login: 'ana', avatarUrl: '' }
    const profile = { ...EMPTY_PROFILE, account }
    const membership = (name: string): Membership => ({
      profile, account,
      credentials: { token: 'token', onUnauthorized: vi.fn() },
      group: { owner: 'ana', name, radminNetwork: 'rede', radminPassword: '' }
    })
    const publishStatus = vi.fn<(status: SessionStatus) => void>()
    let publishers: SessionPublishers | undefined
    const controller = new SessionController({
      availability: { read: vi.fn(async () => undefined), save: vi.fn(async () => undefined) },
      publishStatus,
      publishSyncStatus: vi.fn(),
      createSession: (_membership, current) => {
        publishers = current
        return { isBusy: false, open: vi.fn(), close: vi.fn() } as unknown as PlaySession
      }
    })
    const first = membership('mundo')
    const error = { ...IDLE_SESSION_STATUS, phase: 'error', message: 'Pasta ausente', recovery: 'choose-minecraft-folder' } as const
    controller.attach(first)
    publishers?.publishStatus(error)
    controller.attach(membership('casa'))
    controller.observeRemoteActivity(first.group)()
    controller.attach(first)
    expect(publishStatus.mock.lastCall?.[0]).toMatchObject({ ...error, isLookingForHost: true })
    publishers?.publishStatus(IDLE_SESSION_STATUS)
    expect(publishStatus.mock.lastCall?.[0]).toMatchObject({ ...error, isLookingForHost: false })
  })
})
