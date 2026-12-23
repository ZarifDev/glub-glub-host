import { isDeepStrictEqual } from 'node:util'
import { chosenCommandAccess, mayUseCommands, type CommandAccesses } from '../../shared/command-access'
import { SerialQueue } from '../storage/serial-queue'

export interface CommandGrantsDeps {
  hostLogin: string
  readAccesses(): Promise<CommandAccesses | undefined>
  readMembers(): Promise<{ login: string; nick: string }[]>
  sendCommand(line: string): void
}

export interface PlayerInGame {
  name: string
  isHost: boolean
}

/** Gives and takes the game's commands from who plays, as the group's owner chose. */
export class CommandGrants {
  // In order, so an older answer never undoes a newer choice.
  private readonly queue = new SerialQueue()
  private accesses?: CommandAccesses
  /** What everyone in the game already follows. */
  private applied?: CommandAccesses

  constructor(private readonly deps: CommandGrantsDeps) {}

  get mayHostUseCommands(): boolean {
    return mayUseCommands(chosenCommandAccess(this.accesses, this.deps.hostLogin), true)
  }

  /** Before anyone is in the game. */
  load(): Promise<void> {
    return this.inOrder(async () => {
      this.accesses = this.applied = await this.deps.readAccesses()
    })
  }

  async welcome(player: PlayerInGame): Promise<void> {
    // Not kept waiting for the network: some modpacks need an operator from the start to set up the world.
    if (player.isHost) this.grant(player, this.deps.hostLogin)
    await this.inOrder(async () => this.apply([player], await this.deps.readAccesses()))
  }

  /** For whoever is playing: the owner may have changed it, here or on another PC. */
  refresh(players: PlayerInGame[]): Promise<void> {
    return this.inOrder(async () => {
      const accesses = await this.deps.readAccesses()
      if (isDeepStrictEqual(accesses, this.applied)) return
      await this.apply(players, accesses)
      this.applied = accesses
    })
  }

  private inOrder(task: () => Promise<void>): Promise<void> {
    return this.queue.run(task).catch((error: unknown) => console.warn('Permissão de comandos não conferida', error))
  }

  private async apply(players: PlayerInGame[], accesses: CommandAccesses | undefined): Promise<void> {
    this.accesses = accesses
    if (!accesses) return
    const members = players.some(({ isHost }) => !isHost) ? await this.deps.readMembers() : []
    for (const player of players) {
      const login = player.isHost ? this.deps.hostLogin : members.find(({ nick }) => nick === player.name)?.login
      if (login) this.grant(player, login)
    }
  }

  /** Who was never chosen keeps what they were given in the game. */
  private grant({ name, isHost }: PlayerInGame, login: string): void {
    const access = chosenCommandAccess(this.accesses, login)
    if (!access && !isHost) return
    this.deps.sendCommand(`${mayUseCommands(access, isHost) ? 'op' : 'deop'} ${name}`)
  }
}
