import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { EMPTY_PROFILE } from '../../shared/initial-states'
import { ProfileStore } from './profile-store'

vi.mock('./token-store', () => ({}))

it('resets the old backup limit once and respects subsequent changes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'profile-'))
  try {
    const path = join(dir, 'profile.json')
    const open = () => new ProfileStore({ path, onChange: vi.fn() })
    await writeFile(path, JSON.stringify({ ...EMPTY_PROFILE, settings: { backupLimit: 4, opensAtLogin: false } }))
    const store = open()
    expect((await store.load()).settings).toMatchObject({ backupLimit: 1, opensAtLogin: false })
    await store.update((profile) => ({ ...profile, settings: { ...profile.settings, backupLimit: 3 } }))
    expect((await open().load()).settings.backupLimit).toBe(3)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
