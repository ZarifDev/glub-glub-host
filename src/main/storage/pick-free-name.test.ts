import { describe, expect, it } from 'vitest'
import { pickFreeName } from './pick-free-name'

describe('pickFreeName', () => {
  it('adds -2, -3 and so on until the name is free', async () => {
    const taken = new Set(['mundo', 'mundo-2'])
    expect(await pickFreeName('mundo', async (name) => taken.has(name))).toBe('mundo-3')
    expect(await pickFreeName('casa', async (name) => taken.has(name))).toBe('casa')
  })
})
