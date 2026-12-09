import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadSyncState, planHostStart } from './sync-state'

describe('planHostStart', () => {
  it('resumes only unsent progress built on the current remote world', () => {
    expect(planHostStart({ baseCommit: 'a', hasUnsentChanges: true }, 'a', true)).toBe('resume')
    expect(planHostStart({ baseCommit: 'a', hasUnsentChanges: true }, 'b', true)).toBe('pull')
    expect(planHostStart({ baseCommit: 'a', hasUnsentChanges: false }, 'a', true)).toBe('pull')
    expect(planHostStart({ baseCommit: 'a', hasUnsentChanges: true }, 'a', false)).toBe('pull')
  })
})

describe('loadSyncState', () => {
  it('treats a missing state as clean and an unreadable one as unsent', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sync-state-'))
    expect(await loadSyncState(join(dir, 'ausente.json'))).toEqual({ hasUnsentChanges: false })
    await writeFile(join(dir, 'quebrado.json'), '{')
    expect(await loadSyncState(join(dir, 'quebrado.json'))).toEqual({ hasUnsentChanges: true })
  })
})
