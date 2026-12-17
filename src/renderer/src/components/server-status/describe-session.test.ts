import { describe, expect, it } from 'vitest'
import type { SessionStatus } from '../../../../shared/contract'
import { describeSession } from './describe-session'

const host = { login: 'ana', playerName: 'Ana', radminIp: '26.1.2.3', heartbeatAt: '', hasUnsentWorld: false }

function describeWith(status: Partial<SessionStatus>) {
  return describeSession({ phase: 'idle', players: [], loginsInGame: [], ...status })
}

describe('describeSession', () => {
  it('shows the saved availability while looking for the host', () => {
    expect(describeWith({ isLookingForHost: true, lastKnownAvailability: 'open' })).toMatchObject({ title: 'Servidor aberto', tone: 'success' })
    expect(describeWith({ isLookingForHost: true, lastKnownAvailability: 'closed' })).toMatchObject({ title: 'Servidor parado', tone: 'muted' })
    expect(describeWith({ isLookingForHost: true })).toMatchObject({ title: 'Buscando servidor', tone: 'accent', isSpinning: true })
  })

  it('keeps the saved state without a spinner after a failed lookup', () => {
    const view = describeWith({ isHostStatusUnavailable: true, lastKnownAvailability: 'open' })
    expect(view).toMatchObject({ title: 'Consulta indisponível', detail: 'Último estado: aberto', tone: 'warning' })
    expect(view.isSpinning).toBeUndefined()
  })

  it('parado mostra só o estado', () => {
    expect(describeWith({})).toMatchObject({ title: 'Servidor parado' })
  })

  it('quando você hospeda, mostra o endereço', () => {
    expect(describeWith({ phase: 'hosting', host })).toMatchObject({ title: 'Servidor aberto', address: '26.1.2.3' })
  })

  it('quando outro hospeda, mostra o nick e quantos estão online', () => {
    const view = describeWith({ phase: 'remote-host', host, players: ['a', 'b'] })
    expect(view).toMatchObject({ title: 'Servidor aberto', detail: 'Servidor de Ana · 2 online' })
  })

  it('sem resposta do anfitrião avisa', () => {
    const view = describeWith({ phase: 'remote-host', host, isHostReachable: false })
    expect(view).toMatchObject({ title: 'Sem resposta', tone: 'warning' })
  })

  it('mostra o encerramento que o anfitrião anuncia', () => {
    expect(describeWith({ phase: 'remote-host', host, advertisedActivity: 'stopping' })).toMatchObject({ title: 'Parando', tone: 'danger' })
  })

  it('shows the known host and closing phase while the new selection is confirmed', () => {
    expect(describeWith({
      phase: 'remote-host', host, isLookingForHost: true, lastKnownAvailability: 'open', advertisedActivity: 'stopping'
    })).toMatchObject({ title: 'Parando', tone: 'danger' })
  })
})
