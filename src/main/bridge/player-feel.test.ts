/** What a player would feel: game-like traffic over ways with real distances, while those ways fail. */
import { connect, createServer, type AddressInfo, type Server, type Socket } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openGuestBridge, openHostBridge, type Endpoint } from './bridge'

const LOCAL = '127.0.0.1'
const TICK_MS = 50
const RADMIN_ONE_WAY_MS = 20
const TUNNEL_ONE_WAY_MS = 45
const JITTER_MS = 10
const cleanups: (() => void)[] = []
afterEach(() => cleanups.splice(0).forEach((close) => close()))

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const listening = async (server: Server): Promise<number> => {
  await new Promise<void>((resolve) => server.listen(0, LOCAL, resolve))
  cleanups.push(() => server.close())
  return (server.address() as AddressInfo).port
}

/** A way with distance: bytes arrive later and in order. It can drop, go quiet or come back. */
async function way(target: number, oneWayMs: number, key?: string) {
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
      let queue = Promise.resolve()
      sockets.add(from)
      from.on('error', () => from.destroy())
      from.on('close', () => void queue.then(() => to.destroy()))
      from.on('data', (bytes: Buffer) => {
        const due = Date.now() + oneWayMs + Math.random() * JITTER_MS
        queue = queue.then(async () => {
          await pause(due - Date.now())
          if (!quiet.has(from) && !to.destroyed) to.write(bytes)
        })
      })
    }
  })
  const endpoint: Endpoint = { host: LOCAL, port: await listening(server), key }
  const drop = () => {
    isUp = false
    sockets.forEach((socket) => socket.destroy())
  }
  cleanups.push(drop)
  return { endpoint, drop, goQuiet: () => sockets.forEach((socket) => quiet.add(socket)), restore: () => void (isUp = true) }
}

async function evening(friendCount: number) {
  const minecraft = createServer((socket) => socket.on('error', () => {}).pipe(socket))
  const host = await openHostBridge({ host: LOCAL, port: await listening(minecraft) }, 0, LOCAL)
  cleanups.push(host.close)
  return Promise.all(
    Array.from({ length: friendCount }, async () => {
      const radmin = await way(host.port, RADMIN_ONE_WAY_MS)
      const tunnel = await way(host.sealedPort, TUNNEL_ONE_WAY_MS, host.key)
      const guest = await openGuestBridge(() => [radmin.endpoint, tunnel.endpoint], 0)
      const game = connect(guest.port, LOCAL)
      cleanups.push(() => game.destroy(), guest.close)
      const state = { sent: 0, heard: 0, waiting: [] as { until: number; at: number }[], delays: [] as number[], isDropped: false }
      game.on('data', (bytes: Buffer) => {
        state.heard += bytes.length
        while (state.waiting[0] && state.waiting[0].until <= state.heard) state.delays.push(Date.now() - state.waiting.shift()!.at)
      })
      game.on('close', () => (state.isDropped = true))
      const send = (size: number) => {
        state.waiting.push({ until: (state.sent += size), at: Date.now() })
        game.write(Buffer.alloc(size, 1))
      }
      return { radmin, tunnel, state, send }
    })
  )
}
type Friend = Awaited<ReturnType<typeof evening>>[number]

async function play(friends: Friend[], ticks: number, events: Record<number, () => void> = {}, size = 200) {
  for (let tick = 0; tick < ticks; tick++) {
    events[tick]?.()
    friends.forEach((friend) => friend.send(size))
    await pause(TICK_MS)
  }
  await vi.waitFor(() => friends.forEach(({ state }) => expect(state.heard).toBe(state.sent)), { timeout: 20_000 })
}

/** Round trips in ms, after the first second, while the ways are still being opened. */
function felt({ state }: Friend) {
  const sorted = state.delays.slice(1000 / TICK_MS).sort((a, b) => a - b)
  return { typical: sorted[sorted.length >> 1], worst: sorted[sorted.length - 1] }
}

const report = (name: string, friends: Friend[]) =>
  process.stdout.write(`MEDIDA ${name}: ${friends.map((friend) => `${felt(friend).typical}/${felt(friend).worst}`).join(' ')} ms (tipico/pior)\n`)

describe('what the player feels', { timeout: 60_000 }, () => {
  it('plays at the speed of the nearest way, not of the spare one', async () => {
    const friends = await evening(4)
    await play(friends, 80)
    report('tudo bem', friends)
    friends.forEach((friend) => expect(felt(friend).typical).toBeLessThan(2 * TUNNEL_ONE_WAY_MS))
  })

  it('barely notices Radmin dropping, going quiet or coming back', async () => {
    const friends = await evening(4)
    const [ana, bia, caio, duda] = friends
    await play(friends, 240, {
      40: () => ana.radmin.drop(),
      60: () => bia.radmin.goQuiet(),
      80: () => (ana.radmin.restore(), caio.radmin.drop()),
      120: () => (caio.radmin.restore(), duda.tunnel.drop()),
      160: () => (duda.tunnel.restore(), ana.radmin.drop(), bia.radmin.drop())
    })
    report('um caminho caindo', friends)
    expect(friends.map(({ state }) => state.isDropped)).toEqual([false, false, false, false])
    // The worst moment is only the extra distance of the tunnel.
    friends.forEach((friend) => expect(felt(friend).worst).toBeLessThan(250))
  })

  it('freezes only briefly when both ways are gone, and keeps the game', async () => {
    const friends = await evening(2)
    await play(friends, 160, {
      40: () => friends.forEach(({ radmin, tunnel }) => (radmin.drop(), tunnel.drop())),
      60: () => friends.forEach(({ radmin, tunnel }) => (radmin.restore(), tunnel.restore()))
    })
    report('sem caminho por 1 s', friends)
    expect(friends.map(({ state }) => state.isDropped)).toEqual([false, false])
    friends.forEach((friend) => expect(felt(friend).worst).toBeLessThan(2_000))
  })

  it('carries the burst of a modded world loading while a way drops', async () => {
    const [friend] = await evening(1)
    await pause(800)
    for (let index = 0; index < 200; index++) friend.send(32 * 1024)
    const started = Date.now()
    await pause(100)
    friend.radmin.drop()
    await vi.waitFor(() => expect(friend.state.heard).toBe(friend.state.sent), { timeout: 20_000 })
    process.stdout.write(`MEDIDA carga de 6 MB com queda no meio: ${Date.now() - started} ms\n`)
    expect(friend.state.isDropped).toBe(false)
  })
})
