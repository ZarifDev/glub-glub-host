import { describe, expect, it } from 'vitest'
import type { SessionStatus } from '../../../shared/contract'
import { IDLE_SESSION_STATUS } from '../../../shared/initial-states'
import { keepServerListed } from './server-list'

const host = { login: 'ana', playerName: 'Ana', radminIp: '26.1.2.3', heartbeatAt: '', hasUnsentWorld: false }
const joined = (hostAddress?: string): SessionStatus => ({ ...IDLE_SESSION_STATUS, phase: 'remote-host', host, hostAddress })
const group = { owner: 'dono', name: 'turma' }
const other = { owner: 'dono', name: 'outra' }

function setUp() {
  const written: string[] = []
  const list = keepServerListed(async ({ name }, address) => void written.push(`${name} ${address}`))
  return { written, list }
}

describe('server list entry', () => {
  it('goes back to the host address once the way through the app stops working', async () => {
    const { written, list } = setUp()
    await list(group, joined('127.0.0.1:25570'))
    await list(group, IDLE_SESSION_STATUS)
    await list(group, IDLE_SESSION_STATUS)
    expect(written).toEqual(['turma 127.0.0.1:25570', 'turma 26.1.2.3'])
  })

  it('never writes one group address into another', async () => {
    const { written, list } = setUp()
    await list(group, joined('127.0.0.1:25570'))
    await list(other, IDLE_SESSION_STATUS)
    expect(written).toEqual(['turma 127.0.0.1:25570'])
  })

  it('leaves a direct address as it is when the server closes', async () => {
    const { written, list } = setUp()
    await list(group, joined('ana.e4mc.link'))
    await list(group, IDLE_SESSION_STATUS)
    expect(written).toEqual(['turma ana.e4mc.link'])
  })
})
