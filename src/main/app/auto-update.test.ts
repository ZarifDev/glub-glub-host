import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { AutoUpdate } from './auto-update'

const updater = vi.hoisted(() => ({
  listeners: new Map<string, (update: { version: string }) => void>(),
  on: (event: string, listener: (update: { version: string }) => void) => void updater.listeners.set(event, listener),
  checkForUpdates: vi.fn(async () => null),
  quitAndInstall: vi.fn()
}))

vi.mock('electron', () => ({ app: { isPackaged: true } }))
vi.mock('electron-updater', () => ({ autoUpdater: updater }))

describe('a downloaded update', () => {
  it('waits for the game to close and the app to be idle, then installs by itself', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval'] })
    const folder = await mkdtemp(join(tmpdir(), 'update-'))
    let isPlaying = true
    let isBusy = false
    const isGameRunning = vi.fn(async () => isPlaying)
    const deps = { publish: () => undefined, isHosting: () => false, isAppBusy: () => isBusy, isWindowOnScreen: () => false, isGameRunning, beforeRestart: async () => undefined }
    const prepareCache = vi.fn(async () => undefined)
    const update = new AutoUpdate({ ...deps, prepareCache, autoInstallMarkPath: join(folder, 'mark') })
    update.start()
    await update.checkNow()
    expect(prepareCache).toHaveBeenCalledTimes(1)
    expect(prepareCache).toHaveBeenCalledBefore(updater.checkForUpdates)

    updater.listeners.get('update-downloaded')!({ version: '9.9.9' })
    await vi.waitFor(() => expect(isGameRunning).toHaveBeenCalled())
    expect(updater.quitAndInstall).not.toHaveBeenCalled()

    isPlaying = false
    isBusy = true
    vi.advanceTimersByTime(60 * 60_000)
    expect(updater.quitAndInstall).not.toHaveBeenCalled()

    isBusy = false
    vi.advanceTimersByTime(60 * 60_000)
    await vi.waitFor(() => expect(updater.quitAndInstall).toHaveBeenCalled())
    vi.useRealTimers()
    // The fake hours ask for the install many times at once, and the last ones may still be writing.
    await rm(folder, { recursive: true, force: true, maxRetries: 5 })
  })
})

it('says why it will not restart over a game, instead of ignoring the click', () => {
  const deps = { publish: () => undefined, isHosting: () => true, isAppBusy: () => false, isWindowOnScreen: () => true, isGameRunning: async () => true, beforeRestart: async () => undefined }
  const update = new AutoUpdate({ ...deps, prepareCache: async () => undefined, autoInstallMarkPath: '' })
  vi.useFakeTimers({ toFake: ['setInterval'] })
  update.start()
  updater.listeners.get('update-downloaded')!({ version: '9.9.9' })
  expect(() => update.install()).toThrow('Feche o jogo antes')
  vi.useRealTimers()
})
