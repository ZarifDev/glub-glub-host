import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ServerAvailabilityStore } from './server-availability'

describe('saved server availability', () => {
  it('restores each group independently when the app starts again', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'glub-availability-'))
    try {
      const path = join(folder, 'availability.json')
      const first = { owner: 'Amigos', name: 'Mundo' }
      const second = { owner: 'outros', name: 'mundo' }
      const store = new ServerAvailabilityStore(path)
      await expect(store.read(first)).resolves.toBeUndefined()
      await writeFile(path, JSON.stringify({ 'outros/mundo': 'closed' }))
      await store.save(first, { availability: 'open', closeAction: 'close' })

      const restored = new ServerAvailabilityStore(path)
      await expect(restored.read({ owner: 'amigos', name: 'mundo' })).resolves.toEqual({ availability: 'open', closeAction: 'close' })
      await expect(restored.read(second)).resolves.toEqual({ availability: 'closed' })
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  })
})
