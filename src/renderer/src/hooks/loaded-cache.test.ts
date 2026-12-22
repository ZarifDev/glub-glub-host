import { expect, it, vi } from 'vitest'
import { prefetch, readCached, subscribeCache, updateCached, writeCached } from './loaded-cache'

it('reads ahead only once and tells who is listening about changes', async () => {
  const load = vi.fn(async () => ['a', 'b'])
  prefetch('list', load)
  await vi.waitFor(() => expect(readCached('list')).toEqual(['a', 'b']))
  prefetch('list', load)
  expect(load).toHaveBeenCalledTimes(1)

  const listener = vi.fn()
  const unsubscribe = subscribeCache(listener)
  updateCached<string[]>('list', (names) => names.slice(1))
  unsubscribe()
  writeCached('list', [])
  expect(listener).toHaveBeenCalledTimes(1)
})

it('leaves a key that was never read alone', () => {
  updateCached<string[]>('unread', () => ['a'])
  expect(readCached('unread')).toBeUndefined()
})
