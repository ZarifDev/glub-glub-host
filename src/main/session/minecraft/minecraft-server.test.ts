import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MinecraftServerProcess } from './minecraft-server'

class FakeJava extends EventEmitter {
  stdin = new PassThrough()
  stdout = new PassThrough()
  stderr = new PassThrough()
  pid = 123
  exitCode = null
  signalCode = null
  commands = ''
  isKilled = false

  constructor() {
    super()
    this.stdin.on('data', (chunk) => (this.commands += chunk))
  }

  kill(): void {
    this.isKilled = true
    this.emit('exit')
  }

  async print(line: string): Promise<void> {
    this.stdout.write(`[12:00:00] [Server thread/INFO]: ${line}\n`)
    await vi.advanceTimersByTimeAsync(0)
  }
}

let java: FakeJava
vi.mock('node:child_process', () => ({ spawn: () => java }))
vi.mock('./orphan-server', () => ({ recordServerPid: async () => undefined, clearServerPid: async () => undefined }))

const startServer = () =>
  new MinecraftServerProcess({ runtime: { javaExecutable: 'java', launchArgs: [] }, memoryMb: 1024, serverDir: '.', worldDir: 'saves/Mundo' }, () => undefined)

describe('MinecraftServerProcess.stop', () => {
  beforeEach(() => {
    java = new FakeJava()
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  it('only offers the dedicated JVM for diagnostics while ready', async () => {
    const server = startServer()
    expect(server.diagnosticPid).toBeUndefined()
    await java.print('Done (4.0s)! For help, type "help"')
    expect(server.diagnosticPid).toBe(java.pid)
    await java.print('Stopping server')
    expect(server.diagnosticPid).toBeUndefined()
    expect(java.commands).toBe('')
  })

  it('ends Java at once while mods are still loading', async () => {
    await startServer().stop(60_000)
    expect(java.isKilled).toBe(true)
    expect(java.commands).toBe('')
  })

  it('never cuts a server that is opening the world, however long it takes to get ready', async () => {
    const server = startServer()
    await java.print('Preparing level "Mundo"')
    const stopped = server.stop(60_000)
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(java.isKilled).toBe(false)
    expect(java.commands).toBe('stop\n')
    await java.print('Done (300.0s)! For help, type "help"')
    await vi.advanceTimersByTimeAsync(60_000)
    await stopped
    expect(java.isKilled).toBe(true)
  })

  it('ends a Java that stays alive after the world is on disk', async () => {
    const server = startServer()
    await java.print('Done (4.0s)! For help, type "help"')
    const stopped = server.stop(60_000)
    await java.print('Stopping server')
    await java.print('ThreadedAnvilChunkStorage: All dimensions are saved')
    await vi.advanceTimersByTimeAsync(10_000)
    await stopped
    expect(java.isKilled).toBe(true)
  })

  it('does not take a flush during play for the end of the server', async () => {
    startServer()
    await java.print('Done (4.0s)! For help, type "help"')
    await java.print('ThreadedAnvilChunkStorage: All dimensions are saved')
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(java.isKilled).toBe(false)
  })
})
