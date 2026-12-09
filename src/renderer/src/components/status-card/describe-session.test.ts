import { describe, expect, it } from 'vitest'
import type { SessionStatus } from '../../../../shared/contract'
import { describeSession } from './describe-session'

const host = { login: 'ana', playerName: 'Ana', radminIp: '26.1.2.3', heartbeatAt: '', hasUnsentWorld: false }

function describeWith(status: Partial<SessionStatus>) {
  return describeSession({ phase: 'idle', players: [], ...status })
}

describe('describeSession', () => {
  it('parado convida a jogar', () => {
    expect(describeWith({})).toMatchObject({ title: 'Servidor parado', detail: 'Clique em Jogar' })
  })

  it('quando você hospeda, mostra o endereço', () => {
    expect(describeWith({ phase: 'hosting', host, serverAddress: 'localhost:25570' })).toMatchObject({ title: 'Servidor aberto', address: 'localhost:25570' })
  })

  it('quando outro hospeda, mostra o nick e quantos estão online', () => {
    const view = describeWith({ phase: 'remote-host', host, players: ['a', 'b'] })
    expect(view).toMatchObject({ title: 'Servidor de Ana', detail: '2 online' })
  })

  it('sem resposta do anfitrião avisa', () => {
    const view = describeWith({ phase: 'remote-host', host, isHostReachable: false })
    expect(view).toMatchObject({ title: 'Sem resposta', tone: 'warning' })
  })
})
