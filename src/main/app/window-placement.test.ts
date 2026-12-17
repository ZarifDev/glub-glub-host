import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { loadWindowPlacement, resolveWindowPlacement, saveWindowPlacement } from './window-placement'

it('keeps the normal size alongside the maximized state', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'window-placement-'))
  try {
    const path = join(directory, 'window-placement.json')
    const placement = { width: 1230, height: 780, isMaximized: true }
    saveWindowPlacement(path, placement)
    expect(await loadWindowPlacement(path, { width: 1600, height: 900 })).toEqual(placement)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

it('fits a saved window on a smaller display and ignores invalid sizes', () => {
  expect(resolveWindowPlacement({ width: 1920, height: -1 }, { width: 1024, height: 680 })).toEqual({
    width: 1024, height: 680, isMaximized: false
  })
})
