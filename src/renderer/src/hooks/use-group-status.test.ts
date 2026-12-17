import { expect, it, vi } from 'vitest'
import { repoKey } from '../../../shared/world-repo'
import { createGroupStatusStore } from './use-group-status'

it('keeps each server available synchronously when switching the selected panel', () => {
  type Status = { repo: { owner: string; name: string }; phase: string }
  let publish: (status: Status) => void = () => undefined
  const unsubscribe = vi.fn()
  const listen = vi.fn((receive: typeof publish) => {
    publish = receive
    return unsubscribe
  })
  const store = createGroupStatusStore<Status>(listen)
  const open = { repo: { owner: 'ana', name: 'mundo' }, phase: 'remote-host' }
  const failed = { repo: { owner: 'ana', name: 'casa' }, phase: 'error' }
  const openChanged = vi.fn()
  const failedChanged = vi.fn()
  const stopOpen = store.subscribe(repoKey(open.repo), openChanged)
  const stopFailed = store.subscribe(repoKey(failed.repo), failedChanged)
  publish(open)
  stopOpen()
  expect(unsubscribe).not.toHaveBeenCalled()
  publish(failed)
  publish(open)
  expect(listen).toHaveBeenCalledOnce()
  expect(openChanged).toHaveBeenCalledOnce()
  expect(failedChanged).toHaveBeenCalledOnce()
  expect(store.get(repoKey(failed.repo))).toBe(failed)
  expect(store.get(repoKey({ owner: 'Ana', name: 'Mundo' }))).toBe(open)
  stopFailed()
  expect(unsubscribe).toHaveBeenCalledOnce()
  expect(store.get(repoKey(open.repo))).toBe(open)
})
