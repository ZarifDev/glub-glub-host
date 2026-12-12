import { describe, expect, it } from 'vitest'
import { isSameVersion } from './detect-modpack'

describe('isSameVersion', () => {
  it('finds the installed version in the release file name, and only that one', () => {
    expect(isSameVersion('Linggango-6.6.9.zip', '6.6.9')).toBe(true)
    expect(isSameVersion('Linggango-6.6.10.zip', '6.6.1')).toBe(false)
    expect(isSameVersion('Pack-16.6.9.zip', '6.6.9')).toBe(false)
  })
})
