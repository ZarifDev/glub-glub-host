/** What happens around a game: several friends, leaving and coming back, the host stopping or reopening. */
import { connect, createServer, type AddressInfo, type Server, type Socket } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openGuestBridge, openHostBridge, type Endpoint } from './bridge'

const LOCAL = '127.0.0.1'
const cleanups: (() => void)[] = []
afterEach(() => cleanups.splice(0).forEach((close) => close()))

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const listening = async (server: Server): Promise<number> => {
  await new Promise<void>((resolve) => server.listen(0, LOCAL, resolve))
  cleanups.push(() => server.close())
  return (server.address() as AddressInfo).port
}

/** A Minecraft that answers whatever it is told and counts who is connected. */
async function minecraft() {
  const open = new Set<Socket>()
  let total = 0
  const port = await listening(
    createServer((socket) => {
      total++
      open.add(socket)
      socket.on('error', () => {})
      socket.on('close', () => open.delete(socket))
      socket.pipe(socket)
    })
  )
  return { port, open, total: () => total }
}

function play(port: number) {
  const game = connect(port, LOCAL)
  cleanups.push(() => game.destroy())
  let heard = ''
  let isClosed = false
  game.on('data', (bytes: Buffer) => (heard += bytes))
  game.on('error', () => {})
  game.on('close', () => (isClosed = true))
  return { game, heard: () => heard, isClosed: () => isClosed }
}

async function setUp(paths?: (hostPort: number) => (Endpoint | undefined)[]) {
  const server = await minecraft()
  const host = await openHostBridge({ host: LOCAL, port: server.port }, 0, LOCAL)
  const current = { paths: paths?.(host.port) ?? [{ host: LOCAL, port: host.port }] }
  const guest = await openGuestBridge(() => current.paths, 0)
  cleanups.push(guest.close, host.close)
  return { server, host, guest, current }
}

describe('bridge interactions', { timeout: 30_000 }, () => {
  it('keeps several friends apart, and forgets each one who leaves and comes back', async () => {
    const { server, guest } = await setUp()
    for (let round = 0; round < 3; round++) {
      const friends = ['ana', 'bia', 'caio', 'duda'].map((name) => ({ name: `${name}${round}`, ...play(guest.port) }))
      friends.forEach(({ game, name }) => game.write(name))
      await vi.waitFor(() => friends.forEach(({ heard, name }) => expect(heard()).toBe(name)))
      friends.forEach(({ game }) => game.end())
      await vi.waitFor(() => expect(server.open.size).toBe(0))
    }
    expect(server.total()).toBe(12)
  })

  it('leaves a quiet connection alone past the silence limit', async () => {
    const { server, guest } = await setUp()
    const { game, heard, isClosed } = play(guest.port)
    game.write('oi')
    await vi.waitFor(() => expect(heard()).toBe('oi'))
    await pause(8_000)
    game.write('ainda')
    await vi.waitFor(() => expect(heard()).toBe('oiainda'))
    expect([isClosed(), server.total()]).toEqual([false, 1])
  })

  it('delivers the last words and closes the game when the server drops someone', async () => {
    const { server, guest } = await setUp()
    const { game, heard, isClosed } = play(guest.port)
    game.write('oi ')
    await vi.waitFor(() => expect(heard()).toBe('oi '))
    server.open.forEach((socket) => socket.end('expulso'))
    await vi.waitFor(() => expect([heard(), isClosed()]).toEqual(['oi expulso', true]))
  })

  it('tells a game being played from a look at the server', async () => {
    const { guest } = await setUp()
    const { game, heard } = play(guest.port)
    game.write('oi')
    await vi.waitFor(() => expect(heard()).toBe('oi'))
    expect(guest.isCarryingGame()).toBe(false)
    await pause(10_500)
    expect(guest.isCarryingGame()).toBe(true)
    game.end()
    await vi.waitFor(() => expect(guest.isCarryingGame()).toBe(false))
  })

  it('closes the game at once when the host stops the server', async () => {
    const { host, guest } = await setUp()
    const { game, heard, isClosed } = play(guest.port)
    game.write('oi')
    await vi.waitFor(() => expect(heard()).toBe('oi'))
    host.close()
    await vi.waitFor(() => expect(isClosed()).toBe(true), { timeout: 2_000 })
  })

  it('does not leave a game hanging when the host opened again from scratch', async () => {
    const first = await setUp()
    const { game, heard, isClosed } = play(first.guest.port)
    game.write('oi')
    await vi.waitFor(() => expect(heard()).toBe('oi'))
    await pause(400)
    const second = await openHostBridge({ host: LOCAL, port: first.server.port }, 0, LOCAL)
    cleanups.push(second.close)
    first.current.paths = [{ host: LOCAL, port: second.port }]
    // The old host vanishes without a word, as a crashed PC does.
    vi.spyOn(first.host, 'close')
    ;[...first.server.open][0].pause()
    first.current.paths = [{ host: LOCAL, port: second.port }]
    first.host.close()
    await vi.waitFor(() => expect(isClosed()).toBe(true), { timeout: 10_000 })
    const again = play(first.guest.port)
    again.game.write('voltei')
    await vi.waitFor(() => expect(again.heard()).toBe('voltei'))
  })

  it('joins by a spare path while the first address is dead, and picks up one announced later', async () => {
    const server = await minecraft()
    const host = await openHostBridge({ host: LOCAL, port: server.port }, 0, LOCAL)
    // An address nothing answers on, as Radmin when it is down.
    const paths: (Endpoint | undefined)[] = [{ host: '10.255.255.1', port: 9 }, undefined]
    const guest = await openGuestBridge(() => paths, 0)
    cleanups.push(guest.close, host.close)
    const { game, heard } = play(guest.port)
    game.write('oi')
    await pause(1_000)
    expect(heard()).toBe('')
    paths[1] = { host: LOCAL, port: host.sealedPort, key: host.key }
    await vi.waitFor(() => expect(heard()).toBe('oi'), { timeout: 3_000 })
  })

  it('refuses a flood of nonsense on the open port without growing', async () => {
    const { server, host, guest } = await setUp()
    const stranger = play(host.port)
    stranger.game.write(Buffer.alloc(16, 1))
    stranger.game.write(Buffer.from([0, 0, 0, 0, 0, 0, 0, 255, 255, 255, 255]))
    await vi.waitFor(() => expect(stranger.isClosed()).toBe(true))
    const friend = play(guest.port)
    friend.game.write('oi')
    await vi.waitFor(() => expect(friend.heard()).toBe('oi'))
    expect(server.total()).toBeGreaterThan(0)
  })
})

describe('after this PC stalls', { timeout: 30_000 }, () => {
  it('keeps the paths it has instead of dialing them all again', async () => {
    const server = await minecraft()
    const host = await openHostBridge({ host: LOCAL, port: server.port }, 0, LOCAL)
    let dials = 0
    const door = await listening(
      createServer((near) => {
        dials++
        const far = connect(host.port, LOCAL)
        near.on('error', () => far.destroy()).on('close', () => far.destroy()).pipe(far)
        far.on('error', () => near.destroy()).on('close', () => near.destroy()).pipe(near)
      })
    )
    const guest = await openGuestBridge(() => [{ host: LOCAL, port: door }], 0)
    cleanups.push(guest.close, host.close)
    const { game, heard } = play(guest.port)
    game.write('oi')
    await vi.waitFor(() => expect(heard()).toBe('oi'))
    // Longer than the silence that drops a path, with nothing running meanwhile.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5_000)
    await pause(1_500)
    game.write('voltei')
    await vi.waitFor(() => expect(heard()).toBe('oivoltei'))
    expect(dials).toBe(1)
  })
})

describe('a host whose bridge port is taken', () => {
  it('still opens the bridge for the tunnel', async () => {
    const server = await minecraft()
    const taken = await listening(createServer())
    const host = await openHostBridge({ host: LOCAL, port: server.port }, taken, LOCAL)
    const guest = await openGuestBridge(() => [{ host: LOCAL, port: host.sealedPort, key: host.key }], 0)
    cleanups.push(guest.close, host.close)
    const { game, heard } = play(guest.port)
    game.write('oi')
    await vi.waitFor(() => expect(heard()).toBe('oi'), { timeout: 4_000 })
  })
})

describe('one address for everyone', () => {
  it('passes a friend straight to a host that has no bridge, by either name of this PC', async () => {
    const server = await minecraft()
    const guest = await openGuestBridge(
      () => [],
      0,
      () => ({ host: LOCAL, port: server.port })
    )
    cleanups.push(guest.close)
    for (const name of ['127.0.0.1', '::1']) {
      const game = connect(guest.port, name)
      cleanups.push(() => game.destroy())
      let heard = ''
      game.on('data', (bytes: Buffer) => (heard += bytes))
      game.write('oi')
      await vi.waitFor(() => expect(heard).toBe('oi'))
    }
  })

  it('frees the port as soon as it is closed, for this PC own server to take it', async () => {
    const first = await openGuestBridge(() => [], 0)
    first.close()
    const own = createServer()
    await new Promise<void>((resolve, reject) => own.once('error', reject).listen(first.port, '0.0.0.0', resolve))
    own.close()
  })
})
