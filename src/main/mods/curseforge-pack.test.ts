import { describe, expect, it } from 'vitest'
import { assertSafePack } from './install-mods'
import { modDownloadUrl, modFileName, packArchiveUrl, parseManifest, parsePackSlug } from './curseforge-pack'

describe('parsePackSlug', () => {
  it('takes the name from the page address or from the name alone', () => {
    expect(parsePackSlug('https://www.curseforge.com/minecraft/modpacks/linggango/files')).toBe('linggango')
    expect(parsePackSlug('  Linggango ')).toBe('linggango')
  })

  it('refuses text that is not a pack name', () => {
    expect(() => parsePackSlug('https://example.com/a b')).toThrow()
    expect(() => parsePackSlug('')).toThrow()
  })
})

describe('addresses', () => {
  it('splits the file id the way the download network does', () => {
    expect(packArchiveUrl({ fileId: 10085608, fileName: 'Linggango-6.6.9.zip' })).toBe(
      'https://mediafilez.forgecdn.net/files/10085/608/Linggango-6.6.9.zip'
    )
    expect(modDownloadUrl(1112793, 6451454)).toBe('https://www.cursemaven.com/curse/maven/x-1112793/6451454/x-1112793-6451454.jar')
  })
})

describe('published mods', () => {
  it('pass the safety check that guards what gets installed', () => {
    const file = { name: modFileName(1112793, 6451454), sha1: 'a'.repeat(40), size: 1, url: modDownloadUrl(1112793, 6451454), isClientOnly: false }
    expect(() => assertSafePack({ loader: 'forge', loaderVersion: '1', files: [file] })).not.toThrow()
  })
})

describe('parseManifest', () => {
  const manifest = (loaderId: string) =>
    JSON.stringify({
      minecraft: { version: '1.20.1', modLoaders: [{ id: loaderId, primary: true }] },
      files: [{ projectID: 1, fileID: 2 }]
    })

  it('reads the loader, its version and the mods', () => {
    expect(parseManifest(manifest('forge-47.4.20'))).toEqual({
      loader: 'forge',
      loaderVersion: '47.4.20',
      minecraftVersion: '1.20.1',
      mods: [{ projectId: 1, fileId: 2 }]
    })
  })

  it('refuses ids that are not numbers, since they end up in download addresses', () => {
    const tampered = JSON.stringify({
      minecraft: { version: '1.20.1', modLoaders: [{ id: 'forge-47.4.20', primary: true }] },
      files: [{ projectID: '1/../x', fileID: 2 }]
    })
    expect(() => parseManifest(tampered)).toThrow()
  })

  it('refuses a loader the app cannot run', () => {
    expect(() => parseManifest(manifest('neoforge-21.1.0'))).toThrow()
  })
})
