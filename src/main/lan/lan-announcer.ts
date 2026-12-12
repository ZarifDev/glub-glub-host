import { createSocket } from 'node:dgram'

// Where the game listens for worlds opened to LAN; whatever says this shows up under Multiplayer, in any launcher.
const GAME_LAN_GROUP = '224.0.2.60'
const GAME_LAN_PORT = 4445
// The game drops an entry it stops hearing about.
const ANNOUNCE_INTERVAL_MS = 1_500

export const lanAnnouncement = (serverName: string, port: number): string => `[MOTD]${serverName}[/MOTD][AD]${port}[/AD]`

/** Sent from the given address only, so the players reach the server through that network. */
function send(message: string, address: string, onFailure: (error: unknown) => void): void {
  const socket = createSocket('udp4')
  const finish = (error?: unknown): void => {
    socket.close()
    if (error) onFailure(error)
  }
  socket.once('error', finish)
  socket.bind(0, address, () => {
    try {
      socket.setMulticastInterface(address)
      socket.send(message, GAME_LAN_PORT, GAME_LAN_GROUP, (error) => finish(error))
    } catch (error) {
      // The adapter can vanish between finding the address and using it.
      finish(error)
    }
  })
}

/** Puts the hosted server in the players' list by itself, so nobody types an address. */
export class LanAnnouncer {
  private timer?: NodeJS.Timeout
  private message?: string
  private hasWarned = false

  constructor(
    private readonly port: number,
    private readonly findAddress: () => string | undefined
  ) {}

  /** Without a name, stops. */
  show(serverName: string | undefined): void {
    this.message = serverName === undefined ? undefined : lanAnnouncement(serverName, this.port)
    if (this.message === undefined) {
      clearInterval(this.timer)
      this.timer = undefined
      this.hasWarned = false
      return
    }
    this.timer ??= setInterval(() => this.announce(), ANNOUNCE_INTERVAL_MS)
  }

  /** It repeats every moment, so only the first failure of a hosting is logged. */
  private announce(): void {
    const address = this.findAddress()
    if (!address || !this.message) return
    send(this.message, address, (error) => {
      if (!this.hasWarned) console.warn('Servidor não anunciado na rede', error)
      this.hasWarned = true
    })
  }
}
