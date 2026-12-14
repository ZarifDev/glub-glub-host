import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { sharePlayerSettings } from './player-settings'

async function gameFolder(root: string, name: string, options: string, playedAt?: Date): Promise<string> {
  const folder = join(root, name)
  await mkdir(join(folder, 'logs'), { recursive: true })
  await writeFile(join(folder, 'options.txt'), options)
  if (playedAt) {
    await writeFile(join(folder, 'logs', 'latest.log'), '')
    await utimes(join(folder, 'logs', 'latest.log'), playedAt, playedAt)
  }
  return folder
}

const optionsOf = (folder: string) => readFile(join(folder, 'options.txt'), 'utf8')

describe('sharePlayerSettings', () => {
  it('copies from the folder played last and keeps what it replaced', async () => {
    const root = await mkdtemp(join(tmpdir(), 'settings-'))
    const old = await gameFolder(root, 'old', 'old keys', new Date('2026-01-01'))
    const recent = await gameFolder(root, 'recent', 'my keys', new Date('2026-02-01'))

    await sharePlayerSettings([old, recent])
    expect(await optionsOf(old)).toBe('my keys')
    expect(await readFile(join(old, 'glub-glub-backup', 'options.txt'), 'utf8')).toBe('old keys')

    // A new install, even played last, only receives.
    const fresh = await gameFolder(root, 'fresh', 'defaults', new Date('2026-03-01'))
    await sharePlayerSettings([old, recent, fresh])
    expect(await optionsOf(fresh)).toBe('my keys')
    await rm(root, { recursive: true })
  })
})
