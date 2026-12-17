import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { detectSavesDir, savesDirOf, type SavesDirEnvironment } from './saves-dir'

const appData = join('C:', 'Users', 'ana', 'AppData', 'Roaming')
const minecraftDir = join(appData, '.minecraft')

function environment(files: Record<string, string>, directories: string[]): SavesDirEnvironment {
  return {
    appData,
    readProfilesFile: async (path) => files[path] === undefined ? undefined : JSON.parse(files[path]),
    isDirectory: async (path) => directories.includes(path)
  }
}

describe('detectSavesDir', () => {
  it('uses .minecraft when no profile points elsewhere', async () => {
    expect(await detectSavesDir(environment({}, [minecraftDir]))).toBe(join(minecraftDir, 'saves'))
  })

  it('prefers the game folder of the most recently used profile', async () => {
    const modded = join('D:', 'Jogos', 'mod')
    const profiles = JSON.stringify({
      profiles: {
        antigo: { lastUsed: '2026-01-01T00:00:00.000Z' },
        recente: { gameDir: modded, lastUsed: '2026-05-01T00:00:00.000Z' }
      }
    })
    const env = environment({ [join(minecraftDir, 'launcher_profiles.json')]: profiles }, [minecraftDir, modded])
    expect(await detectSavesDir(env)).toBe(join(modded, 'saves'))
  })

  it('skips game folders that no longer exist and finds nothing without Minecraft', async () => {
    const profiles = JSON.stringify({ profiles: { sumiu: { gameDir: join('E:', 'sumiu'), lastUsed: '2026-05-01' } } })
    const file = { [join(minecraftDir, 'launcher_profiles.json')]: profiles }
    expect(await detectSavesDir(environment(file, [minecraftDir]))).toBe(join(minecraftDir, 'saves'))
    expect(await detectSavesDir(environment({}, []))).toBeUndefined()
  })

  it('survives an unreadable profiles file', async () => {
    const env = environment({ [join(minecraftDir, 'launcher_profiles.json')]: '{' }, [minecraftDir])
    expect(await detectSavesDir(env)).toBe(join(minecraftDir, 'saves'))
  })

  it('uses a valid Store profile alongside malformed profile entries', async () => {
    const modded = join('D:', 'Jogos', 'mod')
    const env = environment({
      [join(minecraftDir, 'launcher_profiles.json')]: JSON.stringify({
        profiles: { empty: null, invalid: { gameDir: 123, lastUsed: true } }
      }),
      [join(minecraftDir, 'launcher_profiles_microsoft_store.json')]: JSON.stringify({
        profiles: { recent: { gameDir: modded, lastUsed: '2026-05-01T00:00:00.000Z' } }
      })
    }, [minecraftDir, modded])
    expect(await detectSavesDir(env)).toBe(join(modded, 'saves'))
  })
})

describe('savesDirOf', () => {
  it('accepts the game folder or the saves folder itself', () => {
    expect(savesDirOf(minecraftDir)).toBe(join(minecraftDir, 'saves'))
    expect(savesDirOf(join(minecraftDir, 'saves'))).toBe(join(minecraftDir, 'saves'))
  })
})
