import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { detectPlayerName } from './detect-player-name'

let appData: string | undefined

async function writeLog(gameDir: string, content: string, playedAt: Date): Promise<void> {
  const folder = join(appData as string, gameDir, 'logs')
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, 'latest.log'), content)
  await utimes(join(folder, 'latest.log'), playedAt, playedAt)
}

describe('detectPlayerName', () => {
  afterEach(() => rm(appData as string, { recursive: true, force: true }))

  it('usa o nick do jogo mais recente', async () => {
    appData = await mkdtemp(join(tmpdir(), 'nick-'))
    await writeLog('.minecraft', '[Render thread/INFO]: Setting user: Antigo\n', new Date(2025, 0, 1))
    await writeLog(join('PrismLauncher', 'instances', 'Vanilla', 'minecraft'), 'Setting user: Novo\n', new Date(2026, 0, 1))
    expect(await detectPlayerName(appData)).toBe('Novo')
  })

  it('usa a conta do launcher quando nunca se jogou', async () => {
    appData = await mkdtemp(join(tmpdir(), 'nick-'))
    await mkdir(join(appData, '.minecraft'), { recursive: true })
    const accounts = { activeAccountLocalId: 'b', accounts: { a: { minecraftProfile: { name: 'Outra' } }, b: { minecraftProfile: { name: 'Ativa' } } } }
    await writeFile(join(appData, '.minecraft', 'launcher_accounts.json'), JSON.stringify(accounts))
    expect(await detectPlayerName(appData)).toBe('Ativa')
  })

  it('não acha nada sem jogo nenhum', async () => {
    appData = await mkdtemp(join(tmpdir(), 'nick-'))
    expect(await detectPlayerName(appData)).toBeUndefined()
  })
})
