/** What a player would feel: game-like traffic over ways with real distances, while those ways fail. */
import { createHash } from 'node:crypto'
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
async function way(target: number, oneWayMs: number, upload: (bytes: number) => number, key?: string) {
  const sockets = new Set<Socket>()
  const quiet = new Set<Socket>()
  let isUp = true
  let downloadBytes = 0
  let uploadBytes = 0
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
        if (from === far) downloadBytes += bytes.length
        else uploadBytes += bytes.length
        const departure = from === far ? upload(bytes.length) : Date.now()
        const due = departure + oneWayMs + Math.random() * JITTER_MS
        queue = queue.then(async () => {
          await pause(Math.max(0, due - Date.now()))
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
  return {
    endpoint,
    downloadBytes: () => downloadBytes,
    uploadBytes: () => uploadBytes,
    drop,
    goQuiet: () => sockets.forEach((socket) => quiet.add(socket)),
    restore: () => void (isUp = true)
  }
}

async function evening(friendCount: number, uploadBytesPerMs = Infinity) {
  let availableAt = 0
  const upload = (bytes: number) => {
    availableAt = Math.max(Date.now(), availableAt) + bytes / uploadBytesPerMs
    return availableAt
  }
  const minecraft = createServer((socket) => socket.on('error', () => {}).pipe(socket))
  const host = await openHostBridge({ host: LOCAL, port: await listening(minecraft) }, 0, LOCAL)
  cleanups.push(host.close)
  return Promise.all(
    Array.from({ length: friendCount }, async () => {
      const radmin = await way(host.port, RADMIN_ONE_WAY_MS, upload)
      const tunnel = await way(host.sealedPort, TUNNEL_ONE_WAY_MS, upload, host.key)
      const guest = await openGuestBridge(() => [radmin.endpoint, tunnel.endpoint], 0)
      const game = connect(guest.port, LOCAL)
      const sent = createHash('sha256')
      const received = createHash('sha256')
      let sequence = 0
      cleanups.push(() => game.destroy(), guest.close)
      const state = { sent: 0, heard: 0, waiting: [] as { until: number; at: number }[], delays: [] as number[], isDropped: false }
      game.on('data', (bytes: Buffer) => {
        received.update(bytes)
        state.heard += bytes.length
        while (state.waiting[0] && state.waiting[0].until <= state.heard) state.delays.push(Date.now() - state.waiting.shift()!.at)
      })
      game.on('close', () => (state.isDropped = true))
      const send = (size: number) => {
        state.waiting.push({ until: (state.sent += size), at: Date.now() })
        const bytes = Buffer.alloc(size, sequence++)
        sent.update(bytes)
        game.write(bytes)
      }
      return { radmin, tunnel, state, send, matches: () => sent.digest('hex') === received.digest('hex') }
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
  it('measures small round trips with and without the bridge on the same loopback', async () => {
    const echo = createServer((socket) => socket.setNoDelay(true).pipe(socket))
    const target = { host: LOCAL, port: await listening(echo) }
    const host = await openHostBridge(target, 0, LOCAL)
    cleanups.push(host.close)
    const guest = await openGuestBridge(() => [
      { host: LOCAL, port: host.port },
      { host: LOCAL, port: host.sealedPort, key: host.key }
    ], 0)
    cleanups.push(guest.close)
    const sockets = [target.port, guest.port].map((port) => connect(port, LOCAL).setNoDelay(true))
    cleanups.push(() => sockets.forEach((socket) => socket.destroy()))
    const message = Buffer.alloc(200)
    const roundTrip = (socket: Socket) => new Promise<number>((resolve, reject) => {
      const start = performance.now()
      socket.once('error', reject)
      socket.once('data', () => {
        socket.off('error', reject)
        resolve(performance.now() - start)
      })
      socket.write(message)
    })
    await pause(900)
    const samples = 500
    const timings = sockets.map(() => [] as number[])
    for (let index = 0; index < samples; index++) {
      for (const [path, socket] of sockets.entries()) timings[path].push(await roundTrip(socket))
    }
    const results = timings.map((times) => ({
      mean: times.reduce((sum, time) => sum + time, 0) / samples,
      p95: times.sort((a, b) => a - b)[Math.floor(samples * 0.95)]
    }))
    process.stdout.write(`MEDIDA local direto/ponte ms: ${JSON.stringify(results)}\n`)
    expect(results[1].p95 - results[0].p95).toBeLessThan(TICK_MS)
  })

  it('delivers one isolated terrain burst followed by movement to a single guest', async () => {
    const [guest] = await evening(1, 2000)
    await pause(900)
    const burstBytes = 32 * 1024
    const sendBurst = async () => {
      const start = guest.state.delays.length
      guest.send(burstBytes)
      await play([guest], 12)
      return Math.max(...guest.state.delays.slice(start))
    }
    const healthy = await sendBurst()
    guest.radmin.goQuiet()
    const stalled = await sendBurst()
    process.stdout.write(`MEDIDA dupla isolada: normal ${healthy} ms, rota silenciosa ${stalled} ms\n`)
    expect(guest.matches()).toBe(true)
    expect(healthy).toBeLessThan(250)
    expect(stalled).toBeLessThan(500)
  })

  it('keeps entity updates moving while several players load terrain together', async () => {
    const uploadBytesPerMs = 1500
    const [observer, ...travellers] = await evening(7, uploadBytesPerMs)
    await pause(900)
    const terrainBytes = 512 * 1024
    travellers.forEach((friend) => friend.send(terrainBytes))
    await play([observer], 60)
    await vi.waitFor(() => travellers.forEach(({ state }) => expect(state.heard).toBe(terrainBytes)), { timeout: 10_000 })
    const worst = Math.max(...observer.state.delays)
    const tunnel = travellers.reduce((sum, friend) => sum + friend.tunnel.downloadBytes(), 0)
    process.stdout.write(`MEDIDA entidades: pior ${worst} ms, túnel ${tunnel} bytes\n`)
    for (const friend of [observer, ...travellers]) expect(friend.matches()).toBe(true)
    expect(worst).toBeLessThan(600)
    expect(tunnel).toBeLessThan(terrainBytes)
  })

  it('keeps a crowded fight responsive on an upload that only fits it once', async () => {
    const uploadBytesPerMs = 190
    const fightBytes = 7 * 1024
    const [friend] = await evening(1, uploadBytesPerMs)
    await pause(900)
    await play([friend], 80, {}, fightBytes)
    const { typical, worst } = felt(friend)
    process.stdout.write(`MEDIDA combate: ${friend.state.sent} bytes, ${friend.tunnel.downloadBytes()} pelo túnel, ${typical}/${worst} ms (tipico/pior)\n`)
    expect(friend.matches()).toBe(true)
    expect(friend.tunnel.downloadBytes()).toBeLessThan(friend.state.sent / 2)
    expect(worst).toBeLessThan(400)
  })

  it('avoids duplicating a terrain burst with a single guest', async () => {
    const uploadBytesPerMs = 2000
    const terrainBytes = 3 * 1024 * 1024
    const [friend] = await evening(1, uploadBytesPerMs)
    await pause(900)
    friend.send(terrainBytes)
    await vi.waitFor(() => expect(friend.state.heard).toBe(terrainBytes), { timeout: 10_000 })
    const tunnel = friend.tunnel.downloadBytes()
    process.stdout.write(`MEDIDA dupla: ${terrainBytes} bytes, ${tunnel} pelo túnel, ${friend.state.delays[0]} ms\n`)
    expect(friend.matches()).toBe(true)
    expect(tunnel).toBeLessThan(terrainBytes / 4)
    expect(friend.state.delays[0]).toBeLessThan(2 * terrainBytes / uploadBytesPerMs)
  })

  it('keeps other players responsive while one loads a large area', async () => {
    const sharedUploadBytesPerMs = 2000
    const [traveller, ...others] = await evening(4, sharedUploadBytesPerMs)
    await pause(900)
    const terrainBytes = 3 * 1024 * 1024
    traveller.send(terrainBytes)
    await pause(100)
    await play(others, 40)
    await vi.waitFor(() => expect(traveller.state.heard).toBe(terrainBytes), { timeout: 10_000 })
    const worst = Math.max(...others.flatMap(({ state }) => state.delays))
    process.stdout.write(`MEDIDA concorrência: pior ${worst} ms, terreno ${traveller.state.delays[0]} ms\n`)
    for (const friend of [traveller, ...others]) expect(friend.matches()).toBe(true)
    expect(worst).toBeLessThan(600)
    expect(traveller.state.delays[0]).toBeLessThan(2 * terrainBytes / sharedUploadBytesPerMs)
  })

  it.each([2400, 2000])('keeps up with continuous terrain on a shared upload of %i bytes/ms', async (sharedUploadBytesPerMs) => {
    const friends = await evening(8, sharedUploadBytesPerMs)
    await pause(900)
    const terrainPerTick = 12 * 1024
    await play(friends, 80, {}, terrainPerTick)
    const sent = friends.reduce((total, friend) => total + friend.state.sent, 0)
    const tunnel = friends.reduce((total, friend) => total + friend.tunnel.downloadBytes(), 0)
    const worst = Math.max(...friends.map((friend) => felt(friend).worst))
    process.stdout.write(`MEDIDA movimento contínuo: ${sent} bytes, ${tunnel} pelo túnel, pior ${worst} ms\n`)
    friends.forEach((friend) => expect(friend.matches()).toBe(true))
    expect(tunnel).toBeLessThan(sent / 4)
  })

  it('shares upload during simultaneous bursts without replaying terrain that is still arriving', async () => {
    const sharedUploadBytesPerMs = 2400
    const friends = await evening(3, sharedUploadBytesPerMs)
    await pause(900)
    const burstBytes = 128 * 1024
    const burstIntervalMs = 210
    const bursts = 12
    for (let index = 0; index < bursts; index++) {
      friends.forEach((friend) => friend.send(burstBytes))
      await pause(burstIntervalMs)
    }
    await vi.waitFor(() => friends.forEach(({ state }) => expect(state.heard).toBe(state.sent)), { timeout: 10_000 })
    const sent = friends.reduce((total, friend) => total + friend.state.sent, 0)
    const tunnel = friends.reduce((total, friend) => total + friend.tunnel.downloadBytes(), 0)
    const worst = Math.max(...friends.flatMap(({ state }) => state.delays))
    process.stdout.write(`MEDIDA rajadas: ${sent} bytes, ${tunnel} pelo túnel, pior ${worst} ms\n`)
    friends.forEach((friend) => expect(friend.matches()).toBe(true))
    expect(tunnel).toBeLessThan(sent / 4)
  })

  it('avoids duplicating terrain over a healthy connection and survives silent loss', async () => {
    const sharedUploadBytesPerMs = 3000
    const friends = await evening(3, sharedUploadBytesPerMs)
    await pause(900)
    const terrainBytes = 32 * 1024
    await play(friends, 40, {}, terrainBytes)
    await pause(400)
    const sent = friends.reduce((total, friend) => total + friend.state.sent, 0)
    const tunnel = friends.reduce((total, friend) => total + friend.tunnel.downloadBytes(), 0)
    process.stdout.write(`MEDIDA terreno: ${sent} bytes do jogo, ${tunnel} bytes pelo túnel\n`)
    report('exploração com upload compartilhado', friends)
    expect(tunnel).toBeLessThan(sent / 4)
    const guestTunnel = friends.reduce((total, friend) => total + friend.tunnel.uploadBytes(), 0)
    process.stdout.write(`MEDIDA envio dos convidados: ${guestTunnel} bytes pelo túnel\n`)
    expect(guestTunnel).toBeLessThan(sent / 4)
    await play(friends, 20, { 4: () => friends[0].radmin.goQuiet() }, terrainBytes)
    expect(friends[0].state.isDropped).toBe(false)
    friends.forEach((friend) => expect(friend.matches()).toBe(true))
    expect(felt(friends[0]).worst).toBeLessThan(1000)
  })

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
