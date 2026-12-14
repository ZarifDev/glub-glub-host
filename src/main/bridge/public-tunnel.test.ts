import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openPublicTunnel } from './public-tunnel'

const clients = vi.hoisted(() => [] as FakeSsh[])
interface FakeSsh extends EventEmitter {
  stdout: EventEmitter
  stderr: EventEmitter
  isKilled: boolean
  kill(): void
}
vi.mock('node:child_process', () => ({
  execFile: (...args: unknown[]) => (args.at(-1) as (error: null) => void)(null),
  spawn: () => {
    const ssh = Object.assign(new EventEmitter(), {
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
      isKilled: false,
      kill: () => {}
    })
    ssh.kill = () => {
      ssh.isKilled = true
      ssh.emit('close')
    }
    clients.push(ssh)
    return ssh
  }
}))
vi.mock('node:fs/promises', () => ({ mkdir: async () => undefined, writeFile: async () => undefined, rm: async () => undefined }))
vi.mock('../storage/stored-file', () => ({ pathExists: async () => true }))

const assign = (index: number) => clients[index].stdout.emit('data', Buffer.from(`tcp://t${index}.example:40${index}`))
const later = (ms: number) => vi.advanceTimersByTimeAsync(ms)

beforeEach(() => {
  clients.length = 0
  vi.useFakeTimers()
})
afterEach(() => vi.useRealTimers())

async function openTunnel() {
  const addresses: string[] = []
  const tunnel = openPublicTunnel({ localPort: 1, onAddress: ({ host }) => addresses.push(host) })
  await later(1)
  return { tunnel, addresses }
}

describe('public tunnel', () => {
  it('opens the next one before the free hour ends and lets the old one end quietly', async () => {
    const { addresses } = await openTunnel()
    assign(0)
    await later(50 * 60_000)
    assign(1)
    expect(addresses).toEqual(['t0.example', 't1.example'])
    expect(clients[0].isKilled).toBe(false)
    clients[0].emit('close')
    await later(10_000)
    expect(clients).toHaveLength(2)
  })

  it('comes back after the connection drops, waiting longer while it keeps failing', async () => {
    await openTunnel()
    assign(0)
    clients[0].emit('close')
    await later(2_000)
    expect(clients).toHaveLength(2)
    clients[1].emit('close')
    await later(2_000)
    expect(clients).toHaveLength(2)
    await later(2_000)
    expect(clients).toHaveLength(3)
  })

  it('starts over a client that never gets an address, and leaves none behind when closed', async () => {
    const { tunnel } = await openTunnel()
    await later(30_000)
    expect(clients[0].isKilled).toBe(true)
    await later(2_000)
    assign(1)
    await later(50 * 60_000)
    tunnel.close()
    expect(clients.map(({ isKilled }) => isKilled)).toEqual([true, true, true])
    await later(60 * 60_000)
    expect(clients).toHaveLength(3)
  })
})
