/** Networks that fail the way real ones do: going silent without closing, and being too slow for the world. */
import { connect, createServer, type AddressInfo, type Server, type Socket } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openGuestBridge, openHostBridge } from './bridge'

const LOCAL = '127.0.0.1'
const MEGABYTE = 1024 * 1024
const cleanups: (() => void)[] = []
afterEach(() => cleanups.splice(0).forEach((close) => close()))

const listening = async (server: Server): Promise<number> => {
  await new Promise<void>((resolve) => server.listen(0, LOCAL, resolve))
  cleanups.push(() => server.close())
  return (server.address() as AddressInfo).port
}

async function network(target: number, bytesPerMs = Infinity) {
  const sockets = new Set<Socket>()
  const silent = new Set<Socket>()
  const server = createServer((near) => {
    const far = connect(target, LOCAL)
    for (const [from, to] of [
      [near, far],
      [far, near]
    ]) {
      sockets.add(from)
      from.on('error', () => from.destroy())
      from.on('close', () => to.destroy())
      from.on('data', (bytes: Buffer) => {
        if (silent.has(from)) return
        to.write(bytes)
        if (bytesPerMs === Infinity) return
        from.pause()
        setTimeout(() => from.resume(), bytes.length / bytesPerMs)
      })
    }
  })
  const port = await listening(server)
  cleanups.push(() => sockets.forEach((socket) => socket.destroy()))
  /** Connections open now carry nothing from here on, and nobody is told; new ones work. */
  const goSilent = () => sockets.forEach((socket) => silent.add(socket))
  return { endpoint: { host: LOCAL, port }, goSilent }
}

async function join(bytesPerMs?: number) {
  let serverSide: Socket | undefined
  const host = await openHostBridge({ host: LOCAL, port: await listening(createServer((socket) => (serverSide = socket))) }, 0, LOCAL)
  const path = await network(host.port, bytesPerMs)
  const guest = await openGuestBridge(() => [path.endpoint], 0)
  const game = connect(guest.port, LOCAL)
  cleanups.push(() => game.destroy(), guest.close, host.close)
  let received = 0
  let isDropped = false
  game.on('data', (bytes: Buffer) => (received += bytes.length))
  game.on('close', () => (isDropped = true))
  await vi.waitFor(() => expect(serverSide).toBeDefined())
  return { server: serverSide!, path, received: () => received, isDropped: () => isDropped }
}

describe('bad networks', { timeout: 40_000 }, () => {
  it('notices a path gone silent and dials again', async () => {
    const { server, path, received, isDropped } = await join()
    server.write('antes')
    await vi.waitFor(() => expect(received()).toBe(5))
    path.goSilent()
    server.write('depois')
    await vi.waitFor(() => expect(received()).toBe(11), { timeout: 15_000 })
    expect(isDropped()).toBe(false)
  })

  it('takes a whole world through a slow connection without dropping', async () => {
    const { server, received, isDropped } = await join(4 * MEGABYTE / 1000)
    server.write(Buffer.alloc(24 * MEGABYTE))
    await vi.waitFor(() => expect(received()).toBe(24 * MEGABYTE), { timeout: 30_000 })
    expect(isDropped()).toBe(false)
  })
})
