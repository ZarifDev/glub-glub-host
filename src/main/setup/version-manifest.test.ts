import { describe, expect, it } from 'vitest'
import { findVersionUrl, parseServerRelease, type VersionManifest } from './version-manifest'

const manifest: VersionManifest = {
  latest: { release: '1.21.4' },
  versions: [
    { id: '1.21.4', url: 'https://example.test/1.21.4.json' },
    { id: '1.20.1', url: 'https://example.test/1.20.1.json' }
  ]
}

describe('findVersionUrl', () => {
  it('acha a URL da versão', () => {
    expect(findVersionUrl(manifest, '1.20.1')).toBe('https://example.test/1.20.1.json')
  })

  it('falha com versão inexistente', () => {
    expect(() => findVersionUrl(manifest, '9.9')).toThrow('9.9')
  })
})

describe('parseServerRelease', () => {
  it('lê URL, sha1 e versão do Java', () => {
    const release = parseServerRelease(
      { downloads: { server: { url: 'u', sha1: 'abc' } }, javaVersion: { majorVersion: 21 } },
      '1.21.4'
    )
    expect(release).toEqual({ serverUrl: 'u', sha1: 'abc', javaMajorVersion: 21 })
  })

  it('usa Java 8 quando a versão não informa', () => {
    const release = parseServerRelease({ downloads: { server: { url: 'u', sha1: 'abc' } } }, '1.12')
    expect(release.javaMajorVersion).toBe(8)
  })

  it('falha quando não há servidor', () => {
    expect(() => parseServerRelease({ downloads: {} }, '1.0')).toThrow('1.0')
  })
})
