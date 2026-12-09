import { describe, expect, it } from 'vitest'
import { describeError, RecoverableError, recoveryOf } from './describe-error'

describe('describeError', () => {
  it('strips the IPC wrapper', () => {
    const wrapped = new Error("Error invoking remote method 'session:play': Error: Radmin sem rede")
    expect(describeError(wrapped)).toBe('Radmin sem rede')
    expect(describeError('texto')).toBe('texto')
  })

  it('defaults the recovery to retry', () => {
    expect(recoveryOf(new Error('x'))).toBe('retry')
    expect(recoveryOf(new RecoverableError('x', 'choose-minecraft-folder'))).toBe('choose-minecraft-folder')
  })
})
