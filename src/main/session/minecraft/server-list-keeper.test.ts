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
  const list = keepServerListed(async ({ name }, address) => void (address && written.push(`${name} ${address}`)))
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

  it('lists the LAN world before anyone opens it, and only until the wait ends', async () => {
    const { written, list } = setUp()
    await list(group, { ...IDLE_SESSION_STATUS, phase: 'starting', isWaitingForPlayer: true })
    await list(group, IDLE_SESSION_STATUS)
    expect(written).toEqual(['turma localhost'])
  })

  it('writes no fallback into the list of whoever hosted', async () => {
    const { written, list } = setUp()
    await list(group, { ...IDLE_SESSION_STATUS, phase: 'hosting', host })
    await list(group, IDLE_SESSION_STATUS)
    expect(written).toEqual(['turma localhost'])
  })

  it('follows every switch of way and ends on the host address', async () => {
    const { written, list } = setUp()
    for (const address of ['ana.e4mc.link', '127.0.0.1:25570', undefined, 'ana.e4mc.link']) await list(group, joined(address))
    await list(group, { ...joined(), host: { ...host, radminIp: '', hasUnsentWorld: true } })
    await list(group, IDLE_SESSION_STATUS)
    expect(written.map((entry) => entry.split(' ')[1])).toEqual(['ana.e4mc.link', '127.0.0.1:25570', '26.1.2.3', 'ana.e4mc.link', '26.1.2.3'])
  })

  it('never writes one group address into another', async () => {
    const { written, list } = setUp()
    await list(group, joined('127.0.0.1:25570'))
    await list(other, IDLE_SESSION_STATUS)
    expect(written).toEqual(['turma 127.0.0.1:25570'])
  })

  it('goes back to the host address once the relay one dies with the server', async () => {
    const { written, list } = setUp()
    await list(group, joined('ana.e4mc.link'))
    await list(group, IDLE_SESSION_STATUS)
    expect(written).toEqual(['turma ana.e4mc.link', 'turma 26.1.2.3'])
  })
})
