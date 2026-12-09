import { describe, expect, it } from 'vitest'
import { findVersionUrl, listReleases, parseServerRelease, type VersionManifest } from './version-manifest'

const manifest: VersionManifest = {
  versions: [
    { id: '1.21.5-pre1', type: 'snapshot', url: 'https://example.test/pre.json' },
    { id: '1.21.4', type: 'release', url: 'https://example.test/1.21.4.json' },
    { id: '1.20.1', type: 'release', url: 'https://example.test/1.20.1.json' }
  ]
}

describe('listReleases', () => {
  it('keeps only releases, newest first', () => {
    expect(listReleases(manifest)).toEqual(['1.21.4', '1.20.1'])
  })
})

describe('findVersionUrl', () => {
  it('finds the version URL', () => {
    expect(findVersionUrl(manifest, '1.20.1')).toBe('https://example.test/1.20.1.json')
  })

  it('fails for an unknown version', () => {
    expect(() => findVersionUrl(manifest, '9.9')).toThrow('9.9')
  })
})

describe('parseServerRelease', () => {
  it('reads URL, sha1 and Java version', () => {
    const release = parseServerRelease(
      { downloads: { server: { url: 'u', sha1: 'abc' } }, javaVersion: { majorVersion: 21 } },
      '1.21.4'
    )
    expect(release).toEqual({ serverUrl: 'u', sha1: 'abc', javaMajorVersion: 21 })
  })

  it('falls back to Java 8', () => {
    expect(parseServerRelease({ downloads: { server: { url: 'u', sha1: 'abc' } } }, '1.12').javaMajorVersion).toBe(8)
  })

  it('fails without a server download', () => {
    expect(() => parseServerRelease({ downloads: {} }, '1.0')).toThrow('1.0')
  })
})
