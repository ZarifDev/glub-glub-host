import { describe, expect, it } from 'vitest'
import { pickWorldFolderName, sanitizeFolderName } from './world-folder-name'

describe('sanitizeFolderName', () => {
  it('replaces characters Windows refuses and avoids reserved names', () => {
    expect(sanitizeFolderName('casa: da/vó?')).toBe('casa- da-vó-')
    expect(sanitizeFolderName('a\\b')).toBe('a-b')
    expect(sanitizeFolderName('mundo. ')).toBe('mundo')
    expect(sanitizeFolderName('CON')).toBe('CON-mundo')
    expect(sanitizeFolderName('...')).toBe('mundo')
  })
})

describe('pickWorldFolderName', () => {
  it('adds a suffix when the folder already holds another world', async () => {
    const taken = new Set(['amigos', 'amigos-2'])
    expect(await pickWorldFolderName('amigos', async (name) => taken.has(name))).toBe('amigos-3')
    expect(await pickWorldFolderName('novos', async (name) => taken.has(name))).toBe('novos')
  })
})
