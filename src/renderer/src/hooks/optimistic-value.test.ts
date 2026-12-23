import { expect, it, vi } from 'vitest'
import { OptimisticValue } from './optimistic-value'

interface Options {
  isPvpAllowed: boolean
  viewDistance: number
}

function setUp() {
  const value = new OptimisticValue<Options>(vi.fn())
  value.confirm({ isPvpAllowed: true, viewDistance: 10 })
  return value
}

it('shows a change before it is saved, even when an older answer arrives meanwhile', async () => {
  const value = setUp()
  let finish: () => void = () => undefined
  const saved = value.save((options) => ({ ...options, isPvpAllowed: false }), () => new Promise((resolve) => (finish = resolve)))
  expect(value.read()?.isPvpAllowed).toBe(false)
  value.confirm({ isPvpAllowed: true, viewDistance: 12 })
  expect(value.read()).toEqual({ isPvpAllowed: false, viewDistance: 12 })
  finish()
  await saved
  expect(value.readConfirmed()).toEqual({ isPvpAllowed: false, viewDistance: 12 })
})

it('takes back only the change that failed', async () => {
  const value = setUp()
  const failed = value.save((options) => ({ ...options, isPvpAllowed: false }), async () => { throw new Error('Sem conexão') })
  const saved = value.save((options) => ({ ...options, viewDistance: 16 }), async () => undefined)
  await expect(failed).rejects.toThrow('Sem conexão')
  await saved
  expect(value.read()).toEqual({ isPvpAllowed: true, viewDistance: 16 })
})
