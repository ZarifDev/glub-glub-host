import { afterEach, describe, expect, it, vi } from 'vitest'
import { JoinFlow, type JoinFlowDeps } from './join-flow'

vi.mock('./collaborators', () => ({ claimAccess: async () => undefined }))

const repo = { owner: 'dono', name: 'mundo' }
const invited = { ...repo, radminNetwork: 'rede', radminPassword: 'senha' }

function setUp() {
  const joinNetwork = vi.fn(async () => false)
  const publishJoinState = vi.fn()
  const flow = new JoinFlow({
    credentials: { token: 'token', onUnauthorized: () => undefined },
    joinNetwork,
    publishJoinState,
    sendJoinRequest: () => {},
    stopJoinRequest: () => {},
    isOwnerOnline: () => false,
    isBeaconListening: () => true
  } as unknown as JoinFlowDeps)
  return { flow, joinNetwork, publishJoinState }
}

describe('join flow', () => {
  afterEach(() => vi.useRealTimers())

  it('enters the invite network before access and says when it could not', async () => {
    vi.useFakeTimers()
    const { flow, joinNetwork, publishJoinState } = setUp()
    flow.start(repo, invited)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(joinNetwork).toHaveBeenCalledWith(invited)
    expect(publishJoinState).toHaveBeenLastCalledWith({ phase: 'waiting', repo, waitReason: 'radmin-not-joined', network: { name: 'rede', password: 'senha' } })
    flow.cancel()
  })

  it('leaves Radmin alone without an invite code', () => {
    const { flow, joinNetwork } = setUp()
    flow.start(repo)
    expect(joinNetwork).not.toHaveBeenCalled()
    flow.cancel()
  })
})
