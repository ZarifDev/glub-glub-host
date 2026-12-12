import { createSocket } from 'node:dgram'

// Where the game listens for worlds opened to LAN; whatever says this shows up under Multiplayer, in any launcher.
const GAME_LAN_GROUP = '224.0.2.60'
const GAME_LAN_PORT = 4445
// The game drops an entry it stops hearing about.
const ANNOUNCE_INTERVAL_MS = 1_500

export const lanAnnouncement = (serverName: string, port: number): string => `[MOTD]${serverName}[/MOTD][AD]${port}[/AD]`

/** Sent from the given address only, so the players reach the server through that network. */
function send(message: string, address: string): void {
  const socket = createSocket('udp4')
  const fail = (error: Error): void => {
    console.warn('Servidor não anunciado na rede', error)
    socket.close()
  }
  socket.once('error', fail)
  socket.bind(0, address, () => {
    socket.setMulticastInterface(address)
    socket.send(message, GAME_LAN_PORT, GAME_LAN_GROUP, (error) => (error ? fail(error) : socket.close()))
  })
}

/** Puts the hosted server in the players' list by itself, so nobody types an address. */
export class LanAnnouncer {
  private timer?: NodeJS.Timeout
  private message?: string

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
      return
    }
    this.timer ??= setInterval(() => {
      const address = this.findAddress()
      if (address && this.message) send(this.message, address)
    }, ANNOUNCE_INTERVAL_MS)
  }
}
