import { randomBytes } from 'node:crypto'
import { connect, createServer, type AddressInfo, type Server, type Socket } from 'node:net'
import type { Duplex } from 'node:stream'
import { CLOSED_NOTICE, MultipathLink, type BridgePressure, type PreviousWrites } from './multipath-link'
import { sourceAddressFor } from './peer-address'
import { createBridgeKey, seal } from './sealed-stream'

export const HOST_BRIDGE_PORT = 25566
// The game's own port, so a friend's entry reads `localhost` like the host's: maps and bookmarks are kept by address.
export const GUEST_BRIDGE_PORT = 25565
// For a PC where something else holds that port.
const SPARE_BRIDGE_PORT = 25570
// Java may try either for `localhost`.
const LOOPBACKS = ['127.0.0.1', '::1']

// A new path says first which connection it belongs to.
const LINK_ID_BYTES = 16
const REDIAL_MS = 250
// The host knows a friend by the Radmin address, so a path through a third party is opened a moment later.
const DIRECT_HEAD_START_MS = 500
// A look at the server lasts an instant; a connection older than this is somebody playing.
const PLAYING_AFTER_MS = 10_000
// Windows alone keeps trying a dead address for over 20 s, long after it may be back.
const CONNECT_TIMEOUT_MS = 3_000
// A path that never says which connection it belongs to is not from the bridge.
const INTRODUCTION_TIMEOUT_MS = 10_000

export interface Endpoint {
  host: string
  port: number
  /** Set on a path through a third party, which is then encrypted. */
  key?: string
}

export interface Bridge {
  samplePressure?(previous: PreviousWrites): BridgePressure
  port: number
  close(): void
}

export interface GuestBridge extends Bridge {
  isCarryingGame(): boolean
}

export interface HostBridge extends Bridge {
  /** Local door for paths through a third party: only whoever holds the key gets past it. */
  sealedPort: number
  key: string
}

function listen(server: Server, links: Set<MultipathLink>, host: string, port: number): Promise<Bridge> {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () =>
      resolve({
        port: (server.address() as AddressInfo).port,
        close: () => {
          server.close()
          for (const link of links) link.close()
        }
      })
    )
  })
}

const dial = ({ host, port }: Endpoint, localAddress?: string): Socket => connect({ host, port, localAddress }).setNoDelay(true)

/**
 * On the joining PC: the game connects here, and every path to the host is kept open underneath. A host
 * without a bridge of its own is named by `direct`, and the connection is only passed along to it.
 */
export async function openGuestBridge(
  paths: () => (Endpoint | undefined)[],
  port = GUEST_BRIDGE_PORT,
  direct: () => Endpoint | undefined = () => undefined
): Promise<GuestBridge> {
  const links = new Set<MultipathLink>()
  const passing = new Set<Socket>()
  const startTimes = new Map<object, number>()

  const passAlong = (game: Socket, target: Endpoint): void => {
    const server = dial(target)
    startTimes.set(game, Date.now())
    passing.add(game)
    for (const [from, to] of [
      [game, server],
      [server, game]
    ]) {
      from.on('error', () => from.destroy())
      from.on('close', () => to.destroy())
      from.pipe(to)
    }
    game.once('close', () => {
      startTimes.delete(game)
      passing.delete(game)
    })
  }

  const accept = (game: Socket): void => {
    const target = direct()
    if (target) return passAlong(game.setNoDelay(true), target)
    const id = randomBytes(LINK_ID_BYTES)
    const startedAt = Date.now()
    const dialed = new Set<string>()
    let hasConnectedDirectly = false
    const link = new MultipathLink(game.setNoDelay(true), () => {
      clearInterval(redial)
      links.delete(link)
      startTimes.delete(link)
    })
    links.add(link)
    startTimes.set(link, startedAt)
    // Every address not yet connected is dialed, so one that changes is joined while the old one still works.
    const connectPaths = (): void => {
      for (const endpoint of paths()) {
        if (!endpoint || (endpoint.key && !hasConnectedDirectly && Date.now() - startedAt < DIRECT_HEAD_START_MS)) continue
        const address = `${endpoint.host}:${endpoint.port}`
        if (dialed.has(address)) continue
        dialed.add(address)
        const socket = dial(endpoint)
        socket.setTimeout(CONNECT_TIMEOUT_MS, () => socket.destroy())
        socket.once('connect', () => {
          socket.setTimeout(0)
          if (!endpoint.key) hasConnectedDirectly = true
          const path = endpoint.key ? seal(socket, endpoint.key, 'guest') : socket
          path.write(id)
          link.attach(path, undefined, Boolean(endpoint.key))
        })
        socket.on('error', () => socket.destroy())
        socket.once('close', () => dialed.delete(address))
      }
    }
    const redial = setInterval(connectPaths, REDIAL_MS).unref()
    connectPaths()
  }

  const servers: Bridge[] = []
  const open = async (at: number): Promise<number> => {
    const main = await listen(createServer(accept), links, LOOPBACKS[0], at)
    servers.push(main)
    // A PC without IPv6 has only the first.
    await listen(createServer(accept), links, LOOPBACKS[1], main.port).then(
      (other) => servers.push(other),
      () => undefined
    )
    return main.port
  }
  const bound = await open(port).catch(() => open(port === GUEST_BRIDGE_PORT ? SPARE_BRIDGE_PORT : 0).catch(() => open(0)))
  return {
    port: bound,
    close: () => {
      for (const server of servers) server.close()
      for (const game of passing) game.destroy()
    },
    isCarryingGame: () => [...startTimes.values()].some((startedAt) => Date.now() - startedAt > PLAYING_AFTER_MS)
  }
}

/** On the host PC: paths naming the same connection join into one towards the Minecraft server. */
export async function openHostBridge(minecraft: Endpoint, port = HOST_BRIDGE_PORT, listenAddress = '0.0.0.0'): Promise<HostBridge> {
  const links = new Set<MultipathLink>()
  const linkById = new Map<string, MultipathLink>()
  const finished = new Set<string>()

  const accept = (path: Duplex, socket: Socket, peer?: string): void => {
    path.on('error', () => path.destroy())
    let head = Buffer.alloc(0)
    const silent = setTimeout(() => path.destroy(), INTRODUCTION_TIMEOUT_MS)
    path.once('close', () => clearTimeout(silent))
    const readId = (bytes: Buffer): void => {
      head = Buffer.concat([head, bytes])
      if (head.length < LINK_ID_BYTES) return
      path.off('data', readId)
      clearTimeout(silent)
      const id = head.toString('hex', 0, LINK_ID_BYTES)
      if (finished.has(id)) return void path.end(CLOSED_NOTICE)
      let link = linkById.get(id)
      if (!link) {
        const created = new MultipathLink(
          dial(minecraft, sourceAddressFor(peer)),
          () => {
            finished.add(id)
            links.delete(created)
            linkById.delete(id)
          },
          () => links.size
        )
        links.add(created)
        linkById.set(id, created)
        link = created
      }
      link.attach(path, head.subarray(LINK_ID_BYTES), peer === undefined, socket)
    }
    path.on('data', readId)
  }

  const key = createBridgeKey()
  const direct = (at: number) => listen(createServer((socket) => accept(socket.setNoDelay(true), socket, socket.remoteAddress)), links, listenAddress, at)
  // Taken by another program, friends lose only the straight way in: the tunnel still needs the bridge.
  const open = await direct(port).catch((error: unknown) => {
    console.warn('Porta da ponte ocupada, só o túnel', error)
    return direct(0)
  })
  const sealed = await listen(
    createServer((socket) => accept(seal(socket.setNoDelay(true), key, 'host'), socket)),
    links,
    '127.0.0.1',
    0
  )
  return {
    port: open.port,
    samplePressure(previous) {
      const sample = { directBytes: 0, tunnelBytes: 0, direct: 0, tunnels: 0, waitingBytes: 0, oldestMs: 0, blockedPaths: 0 }
      const now = Date.now()
      for (const link of links) link.samplePressure(sample, now, previous)
      return sample
    },
    sealedPort: sealed.port,
    key,
    close: () => {
      open.close()
      sealed.close()
    }
  }
}
