import { describe, expect, it } from 'vitest'
import { pickFreeRepoName } from './create-group'

describe('pickFreeRepoName', () => {
  it('adds -2, -3… until the name is free', async () => {
    const taken = new Set(['mundo', 'mundo-2'])
    expect(await pickFreeRepoName('mundo', async (name) => taken.has(name))).toBe('mundo-3')
    expect(await pickFreeRepoName('casa', async (name) => taken.has(name))).toBe('casa')
  })
})
