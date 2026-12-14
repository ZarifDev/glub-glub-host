/** An evening with several friends on different PCs, each reaching the host a different way. */
import { createHash, randomBytes } from 'node:crypto'
import { connect, createServer, type AddressInfo, type Server, type Socket } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openGuestBridge, openHostBridge, type Endpoint } from './bridge'

const LOCAL = '127.0.0.1'
const TICKS = 120
const TICK_MS = 25
const cleanups: (() => void)[] = []
afterEach(() => cleanups.splice(0).forEach((close) => close()))

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const listening = async (server: Server): Promise<number> => {
  await new Promise<void>((resolve) => server.listen(0, LOCAL, resolve))
  cleanups.push(() => server.close())
  return (server.address() as AddressInfo).port
}

/** One person's way to the host, which can fail by closing or just go quiet, and come back. */
async function way(target: number, key?: string) {
  const sockets = new Set<Socket>()
  const quiet = new Set<Socket>()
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
      from.on('data', (bytes: Buffer) => quiet.has(from) || to.write(bytes))
    }
  })
  const endpoint: Endpoint = { host: LOCAL, port: await listening(server), key }
  const fail = () => {
    isUp = false
    sockets.forEach((socket) => socket.destroy())
  }
  cleanups.push(fail)
  return { endpoint, fail, goQuiet: () => sockets.forEach((socket) => quiet.add(socket)), restore: () => void (isUp = true) }
}

const digest = () => {
  const hash = createHash('sha256')
  return { add: (bytes: Buffer | string) => hash.update(bytes), value: () => hash.copy().digest('hex') }
}

describe('several friends', { timeout: 40_000 }, () => {
  it('each keeps their own game whole while their ways fail differently', async () => {
    // The server says back to each one what that one sent, so a byte in the wrong game would show.
    let connections = 0
    const minecraft = createServer((socket) => {
      connections++
      socket.on('error', () => {})
      socket.pipe(socket)
    })
    const host = await openHostBridge({ host: LOCAL, port: await listening(minecraft) }, 0, LOCAL)
    cleanups.push(host.close)
    const radmin = () => way(host.port)
    const tunnel = () => way(host.sealedPort, host.key)

    const ana = [await radmin(), undefined]
    const bia = [undefined, await tunnel()]
    const caio = [await radmin(), await tunnel()]
    const duda = [await radmin(), await tunnel()]
    const eli = [await radmin(), await tunnel()]

    const friends = await Promise.all(
      [ana, bia, caio, duda, eli].map(async (ways) => {
        const guest = await openGuestBridge(() => ways.map((each) => each?.endpoint), 0)
        const game = connect(guest.port, LOCAL)
        cleanups.push(() => game.destroy(), guest.close)
        const sent = digest()
        const heard = digest()
        // When each message was sent, to tell how long the slowest one took to come back.
        const state = { isDropped: false, waiting: [] as { until: number; at: number }[], sentBytes: 0, heardBytes: 0, worstMs: 0 }
        game.on('data', (bytes: Buffer) => {
          heard.add(bytes)
          state.heardBytes += bytes.length
          while (state.waiting[0] && state.waiting[0].until <= state.heardBytes) state.worstMs = Math.max(state.worstMs, Date.now() - state.waiting.shift()!.at)
        })
        game.on('close', () => (state.isDropped = true))
        return { game, sent, heard, state }
      })
    )

    const events: Record<number, () => void> = {
      // Ana's only way blinks, Bia's tunnel is opened again, Caio loses Radmin, Duda's Radmin goes quiet.
      15: () => (ana[0]!.fail(), caio[0]!.fail()),
      30: () => duda[0]!.goQuiet(),
      45: () => (ana[0]!.restore(), bia[1]!.fail()),
      60: () => (bia[1]!.restore(), eli[1]!.fail()),
      // Caio and Eli swap which way is alive.
      75: () => (caio[0]!.restore(), eli[1]!.restore()),
      90: () => (caio[1]!.fail(), eli[0]!.fail())
    }
    for (let tick = 0; tick < TICKS; tick++) {
      events[tick]?.()
      for (const friend of friends) {
        const bytes = randomBytes(3_000)
        friend.sent.add(bytes)
        friend.state.waiting.push({ until: (friend.state.sentBytes += bytes.length), at: Date.now() })
        friend.game.write(bytes)
      }
      await pause(TICK_MS)
    }
    await vi.waitFor(() => friends.forEach(({ heard, sent }) => expect(heard.value()).toBe(sent.value())), { timeout: 20_000 })
    expect(friends.map(({ state }) => state.isDropped)).toEqual([false, false, false, false, false])
    expect(connections).toBe(friends.length)
    // Caio, Duda and Eli always had one way working, so they must not have felt any of it.
    const worst = friends.map(({ state }) => state.worstMs)
    process.stdout.write(`MEDIDA pior atraso de cada amigo: ${worst.join(', ')} ms\n`)
    expect(Math.max(...worst.slice(2))).toBeLessThan(400)
  })

  it('moves to a new tunnel address without a pause', async () => {
    const minecraft = createServer((socket) => socket.on('error', () => {}).pipe(socket))
    const host = await openHostBridge({ host: LOCAL, port: await listening(minecraft) }, 0, LOCAL)
    cleanups.push(host.close)
    const first = await way(host.sealedPort, host.key)
    const second = await way(host.sealedPort, host.key)
    const paths = [first.endpoint]
    const guest = await openGuestBridge(() => paths, 0)
    const game = connect(guest.port, LOCAL)
    cleanups.push(() => game.destroy(), guest.close)
    let heard = 0
    game.on('data', (bytes: Buffer) => (heard += bytes.length))
    const roundTrip = async () => {
      const at = Date.now()
      const until = heard + 100
      game.write(Buffer.alloc(100))
      await vi.waitFor(() => expect(heard).toBe(until), { interval: 5, timeout: 5_000 })
      return Date.now() - at
    }
    await roundTrip()
    paths[0] = second.endpoint
    await pause(800)
    first.fail()
    expect(await roundTrip()).toBeLessThan(200)
  })
})
