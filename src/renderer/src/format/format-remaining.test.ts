import { describe, expect, it } from 'vitest'
import { formatRemaining } from './format-remaining'

describe('formatRemaining', () => {
  it('arredonda para cima em segundos, minutos e horas', () => {
    expect(formatRemaining(0.2)).toBe('falta 1 s')
    expect(formatRemaining(61)).toBe('faltam 2 min')
    expect(formatRemaining(3601)).toBe('faltam 2 h')
  })
})
