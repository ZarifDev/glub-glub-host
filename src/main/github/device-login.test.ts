import { describe, expect, it } from 'vitest'
import { ExpiredCodeError, interpretTokenPoll } from './device-login'

describe('interpretTokenPoll', () => {
  it('returns the token once granted', () => {
    expect(interpretTokenPoll({ access_token: 'gho_abc' }, 5)).toEqual({ kind: 'token', token: 'gho_abc' })
  })

  it('keeps the interval while pending and backs off on slow_down', () => {
    expect(interpretTokenPoll({ error: 'authorization_pending' }, 5)).toEqual({ kind: 'wait', intervalSeconds: 5 })
    expect(interpretTokenPoll({ error: 'slow_down' }, 5)).toEqual({ kind: 'wait', intervalSeconds: 10 })
    expect(interpretTokenPoll({ error: 'slow_down', interval: 15 }, 5)).toEqual({ kind: 'wait', intervalSeconds: 15 })
  })

  it('turns terminal errors into short messages', () => {
    expect(() => interpretTokenPoll({ error: 'expired_token' }, 5)).toThrow(ExpiredCodeError)
    expect(() => interpretTokenPoll({ error: 'access_denied' }, 5)).toThrow('Login cancelado')
    expect(() => interpretTokenPoll({ error: 'incorrect_client_credentials' }, 5)).toThrow('Login do GitHub falhou')
  })
})
