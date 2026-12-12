import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { carryPlayerData, offlineUuid } from './carry-player-data'

describe('carryPlayerData', () => {
  it('gives the offline server identity', () => {
    expect(offlineUuid('Notch')).toBe('b50ad385-829d-3141-a216-7e7d7539ba7f')
  })

  it('moves the inventory to the new nick, and never over another', async () => {
    const world = await mkdtemp(join(tmpdir(), 'nicks-'))
    const fileOf = (nick: string): string => join(world, 'playerdata', `${offlineUuid(nick)}.dat`)
    await mkdir(join(world, 'playerdata'))
    await writeFile(fileOf('Ana'), 'ana')
    await writeFile(fileOf('Bia'), 'bia')
    await carryPlayerData(world, [
      { nick: 'Aninha', previousNicks: ['Ana'] },
      { nick: 'Bia', previousNicks: [] },
      { nick: 'Caio', previousNicks: ['Bia'] }
    ])
    expect(await readFile(fileOf('Aninha'), 'utf8')).toBe('ana')
    expect(await readFile(fileOf('Bia'), 'utf8')).toBe('bia')
    await rm(world, { recursive: true })
  })
})
