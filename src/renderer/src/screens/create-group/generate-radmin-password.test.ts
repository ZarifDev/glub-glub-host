import { describe, expect, it } from 'vitest'
import { generateRadminPassword } from './generate-radmin-password'

describe('generateRadminPassword', () => {
  it('gera 12 caracteres sem ambíguos', () => {
    const password = generateRadminPassword()
    expect(password).toMatch(/^[a-km-zA-HJ-NP-Z2-9]{12}$/)
  })

  it('não repete entre chamadas', () => {
    expect(generateRadminPassword()).not.toBe(generateRadminPassword())
  })
})
