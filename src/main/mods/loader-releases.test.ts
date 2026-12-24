import { afterEach, expect, it, vi } from 'vitest'
import { installerPlace, latestLoaderVersion, loaderVersionId, newestOf } from './loader-releases'

afterEach(() => vi.unstubAllGlobals())
const answer = (body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body))))

it('prefers the highest finished release, and a beta only when there is nothing else', () => {
  expect(newestOf(['0.30.0-beta.1', '0.9.0', '0.26.4'])).toBe('0.26.4')
  expect(newestOf(['26.4.0.9-beta', '26.4.0.34-beta'])).toBe('26.4.0.34-beta')
  expect(newestOf([])).toBeUndefined()
})

it('finds the NeoForge of each game, whichever way its versions are counted', async () => {
  answer({ versions: ['21.0.5', '21.1.9', '21.1.200', '21.10.3', '26.1.0.5', '26.1.2.7'] })
  expect(await latestLoaderVersion('neoforge', '1.21.1')).toBe('21.1.200')
  expect(await latestLoaderVersion('neoforge', '1.21')).toBe('21.0.5')
  expect(await latestLoaderVersion('neoforge', '1.21.10')).toBe('21.10.3')
  expect(await latestLoaderVersion('neoforge', '26.1')).toBe('26.1.0.5')
  await expect(latestLoaderVersion('neoforge', '1.19.2')).rejects.toThrow('NeoForge não existe para 1.19.2')
  answer({ versions: ['1.20.1-47.1.5', '1.20.1-47.1.106'] })
  expect(await latestLoaderVersion('neoforge', '1.20.1')).toBe('47.1.106')
})

it('knows each build by the name its installer gives it', () => {
  expect(loaderVersionId({ loader: 'neoforge', loaderVersion: '21.1.200' }, '1.21.1')).toBe('neoforge-21.1.200')
  expect(loaderVersionId({ loader: 'neoforge', loaderVersion: '47.1.106' }, '1.20.1')).toBe('1.20.1-forge-47.1.106')
  expect(loaderVersionId({ loader: 'quilt', loaderVersion: '0.26.4' }, '1.21.1')).toBe('quilt-loader-0.26.4-1.21.1')
  expect(installerPlace({ loader: 'neoforge', loaderVersion: '47.1.106' }, '1.20.1').libraryFolder).toBe('libraries/net/neoforged/forge/1.20.1-47.1.106')
  expect(installerPlace({ loader: 'forge', loaderVersion: '47.4.20' }, '1.20.1').url).toBe('https://maven.minecraftforge.net/net/minecraftforge/forge/1.20.1-47.4.20/forge-1.20.1-47.4.20-installer.jar')
})
