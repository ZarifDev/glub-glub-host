import { expect, it } from 'vitest'
import { SerialQueue } from './serial-queue'

it('waits also for what was asked for during the wait', async () => {
  const queue = new SerialQueue()
  const done: string[] = []
  void queue.run(async () => {
    void queue.run(async () => void done.push('segunda'))
    done.push('primeira')
  })
  await queue.whenIdle()
  expect(done).toEqual(['primeira', 'segunda'])
  expect(queue.isBusy).toBe(false)
})
