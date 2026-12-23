import { expect, it, vi } from 'vitest'
import { createLatestState } from './use-subscription'

it('hands a screen opened later the current value from its first read', () => {
  let publish: (value: string | undefined) => void = () => undefined
  const state = createLatestState<string | undefined>((listener) => {
    publish = listener
    listener('aberto')
    return () => undefined
  })
  expect(state.read('inicial')).toBe('aberto')

  const changed = vi.fn()
  state.subscribe(changed)()
  publish(undefined)
  expect(changed).not.toHaveBeenCalled()
  expect(state.read('inicial')).toBeUndefined()
})
