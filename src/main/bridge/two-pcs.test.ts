/** What a friend would feel: the host's PC sends a game tick every 50 ms and the delay of each one is timed. */
import { connect, createServer, type AddressInfo, type Server, type Socket } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openGuestBridge, openHostBridge } from './bridge'

const LOCAL = '127.0.0.1'
const TICK_MS = 50
const cleanups: (() => void)[] = []
afterEach(() => cleanups.splice(0).forEach((close) => close()))

const listening = async (server: Server): Promise<number> => {
  await new Promise<void>((resolve) => server.listen(0, LOCAL, resolve))
  cleanups.push(() => server.close())
  return (server.address() as AddressInfo).port
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function network(target: number, delayMs: number) {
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
      from.on('data', (bytes) => setTimeout(() => to.destroyed || to.write(bytes), delayMs))
    }
  })
  const port = await listening(server)
  const cut = () => {
    isUp = false
    sockets.forEach((socket) => socket.destroy())
  }
  cleanups.push(cut)
  return { endpoint: { host: LOCAL, port }, cut, restore: () => void (isUp = true) }
}

/** Plays for `ticks` and answers the longest any tick took to arrive. */
async function play(delays: number[], events: (paths: Awaited<ReturnType<typeof network>>[]) => Record<number, () => void>, ticks = 80) {
  let serverSide: Socket | undefined
  const host = await openHostBridge({ host: LOCAL, port: await listening(createServer((socket) => (serverSide = socket))) }, 0, LOCAL)
  const paths = await Promise.all(delays.map((delayMs) => network(host.port, delayMs)))
  const guest = await openGuestBridge(() => paths.map((path) => path.endpoint), 0)
  const game = connect(guest.port, LOCAL)
  cleanups.push(() => game.destroy(), guest.close, host.close)
  const sentAt: number[] = []
  const waited: number[] = []
  let pending = ''
  game.on('data', (bytes) => {
    pending += bytes
    const lines = pending.split('\n')
    pending = lines.pop()!
    for (const line of lines) waited[Number(line)] = Date.now() - sentAt[Number(line)]
  })
  await vi.waitFor(() => expect(serverSide).toBeDefined())
  await pause(700)
  const schedule = events(paths)
  for (let tick = 0; tick < ticks; tick++) {
    schedule[tick]?.()
    sentAt[tick] = Date.now()
    serverSide!.write(`${tick}\n`)
    await pause(TICK_MS)
  }
  await vi.waitFor(() => expect(waited.filter((value) => value !== undefined)).toHaveLength(ticks), { timeout: 10_000 })
  return Math.max(...waited)
}

const report = (situation: string, worstMs: number) => process.stdout.write(`MEDIDA ${situation}: ${worstMs} ms\n`)

describe('two PCs', { timeout: 30_000 }, () => {
  it('does not feel one of two paths dying', async () => {
    const worst = await play([20, 40], ([first]) => ({ 20: first.cut }))
    report('um de dois caminhos cai', worst)
    expect(worst).toBeLessThan(200)
  })

  it('always gets the faster path, whichever is slow', async () => {
    const worst = await play([400, 20], () => ({}))
    report('um caminho lento (400 ms) e um bom', worst)
    expect(worst).toBeLessThan(200)
  })

  it('freezes and resumes when the only path blinks', async () => {
    const worst = await play([20], ([only]) => ({ 20: only.cut, 40: only.restore }))
    report('caminho unico fora por 1 s', worst)
    expect(worst).toBeGreaterThan(900)
    expect(worst).toBeLessThan(2_500)
  })
})
