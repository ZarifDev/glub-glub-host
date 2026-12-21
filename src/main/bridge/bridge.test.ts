import { createHash, randomBytes } from 'node:crypto'
import { connect, createServer, type AddressInfo, type Server, type Socket } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openGuestBridge, openHostBridge, type Bridge } from './bridge'

const LOCAL = '127.0.0.1'
const cleanups: (() => void)[] = []
afterEach(() => cleanups.splice(0).forEach((close) => close()))

async function listening(server: Server): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, LOCAL, resolve))
  cleanups.push(() => server.close())
  return (server.address() as AddressInfo).port
}

/** A network path between the two PCs that can be cut and brought back. */
async function network(target: number) {
  const sockets = new Set<Socket>()
  let isUp = true
  const server = createServer((near) => {
    if (!isUp) return void near.destroy()
    const far = connect(target, LOCAL)
    for (const [from, to] of [
      [near, far],
      [far, near]
    ]) {
      sockets.add(from)
      from.on('error', () => from.destroy())
      from.on('close', () => to.destroy())
      from.pipe(to)
    }
  })
  const port = await listening(server)
  const cut = () => {
    isUp = false
    sockets.forEach((socket) => socket.destroy())
    sockets.clear()
  }
  cleanups.push(cut)
  return { endpoint: { host: LOCAL, port }, cut, restore: () => void (isUp = true) }
}

function collect(socket: Socket) {
  const chunks: Buffer[] = []
  socket.on('data', (bytes: Buffer) => chunks.push(bytes))
  return () => createHash('sha256').update(Buffer.concat(chunks)).digest('hex')
}

async function evening() {
  let minecraftSide!: Socket
  let connections = 0
  const minecraft = createServer((socket) => {
    connections++
    minecraftSide = socket
  })
  const host: Bridge = await openHostBridge({ host: LOCAL, port: await listening(minecraft) }, 0, LOCAL)
  const paths = [await network(host.port), await network(host.port)]
  const guest = await openGuestBridge(() => paths.map((path) => path.endpoint), 0)
  cleanups.push(guest.close, host.close)
  const game = connect(guest.port, LOCAL)
  cleanups.push(() => game.destroy())
  await vi.waitFor(() => expect(connections).toBe(1))
  return { game, server: minecraftSide, paths, connections: () => connections }
}

describe('bridge', () => {
  it('keeps one game connection intact while paths die and come back', async () => {
    const { game, server, paths, connections } = await evening()
    const [first, second] = paths
    const atServer = collect(server)
    const atGame = collect(game)
    const sentByGame = createHash('sha256')
    const sentByServer = createHash('sha256')
    let isDropped = false
    game.on('close', () => (isDropped = true))
    const events: Record<number, () => void> = {
      20: first.cut,
      40: first.restore,
      60: second.cut,
      // Both down for a while: nothing is lost, it waits.
      80: first.cut,
      100: () => (first.restore(), second.restore())
    }
    for (let tick = 0; tick < 150; tick++) {
      events[tick]?.()
      const up = randomBytes(700)
      const down = randomBytes(40_000)
      sentByGame.update(up)
      sentByServer.update(down)
      game.write(up)
      server.write(down)
      await new Promise((resolve) => setTimeout(resolve, tick >= 80 && tick < 100 ? 40 : 10))
    }
    const expected = [sentByGame.digest('hex'), sentByServer.digest('hex')]
    await vi.waitFor(() => expect([atServer(), atGame()]).toEqual(expected), { timeout: 10_000 })
    expect(isDropped).toBe(false)
    expect(connections()).toBe(1)
  }, 30_000)

  it('closes both ends when the game leaves, after delivering what it sent', async () => {
    const { game, server } = await evening()
    const atServer = collect(server)
    let isClosed = false
    server.on('close', () => (isClosed = true))
    game.end('tchau')
    await vi.waitFor(() => expect(isClosed).toBe(true))
    expect(atServer()).toBe(createHash('sha256').update('tchau').digest('hex'))
  })
})

describe('a path through a third party', () => {
  it('carries the game only for whoever holds the key, unreadable on the way', async () => {
    let connections = 0
    const minecraft = createServer((socket) => {
      connections++
      socket.pipe(socket)
    })
    const host = await openHostBridge({ host: LOCAL, port: await listening(minecraft) }, 0, LOCAL)
    const seen: Buffer[] = []
    const thirdParty = createServer((near) => {
      const far = connect(host.sealedPort, LOCAL)
      near.on('data', (bytes: Buffer) => (seen.push(bytes), far.write(bytes)))
      far.on('data', (bytes: Buffer) => (seen.push(bytes), near.write(bytes)))
      for (const [from, to] of [[near, far], [far, near]]) {
        from.on('error', () => from.destroy())
        from.on('close', () => to.destroy())
      }
    })
    const port = await listening(thirdParty)
    const previous = new WeakMap()
    const join = async (key: string) => {
      const guest = await openGuestBridge(() => [{ host: LOCAL, port, key }, undefined], 0)
      const game = connect(guest.port, LOCAL)
      cleanups.push(() => game.destroy(), guest.close)
      let echoed = ''
      game.on('data', (bytes) => (echoed += bytes))
      game.write('segredo do chat')
      return { heard: () => echoed, send: () => game.write('!') }
    }
    cleanups.push(host.close)
    const stranger = await join('00'.repeat(32))
    await new Promise((resolve) => setTimeout(resolve, 700))
    expect([connections, stranger.heard()]).toEqual([0, ''])

    const friend = await join(host.key)
    await vi.waitFor(() => expect(friend.heard()).toBe('segredo do chat'))
    expect(host.samplePressure?.(previous)).toMatchObject({ tunnels: 1, direct: 0, tunnelBytes: 0 })
    friend.send()
    await vi.waitFor(() => expect(friend.heard()).toBe('segredo do chat!'))
    expect(host.samplePressure?.(previous)?.tunnelBytes).toBeGreaterThan(0)
    expect(Buffer.concat(seen).toString()).not.toContain('segredo')
  })
})
