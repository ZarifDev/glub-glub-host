import { describe, expect, it } from 'vitest'
import { parseServerLine } from './server-log'

describe('parseServerLine', () => {
  it('reads server events', () => {
    expect(parseServerLine('[12:00:00] [Server thread/INFO]: Done (4.2s)! For help, type "help"')).toEqual({ kind: 'ready' })
    expect(parseServerLine('[12:00:00] [Server thread/INFO]: Saved the game')).toEqual({ kind: 'saved' })
    expect(parseServerLine('[12:00:00] [Server thread/INFO]: Steve_1 joined the game')).toEqual({ kind: 'joined', playerName: 'Steve_1' })
    expect(parseServerLine('[12:00:00] [Server thread/INFO]: Alex left the game')).toEqual({ kind: 'left', playerName: 'Alex' })
  })

  it('reads startup failures', () => {
    expect(parseServerLine('[12:00:00] [Server thread/WARN]: **** FAILED TO BIND TO PORT!')).toEqual({ kind: 'failure', failure: 'port-in-use' })
    expect(parseServerLine('Error: Could not reserve enough space for 8388608KB object heap')).toEqual({
      kind: 'failure',
      failure: 'out-of-memory'
    })
  })

  it('ignores chat and other lines', () => {
    expect(parseServerLine('[12:00:00] [Server thread/INFO]: <Bob> Eve joined the game')).toBeUndefined()
    expect(parseServerLine('[12:00:00] [Server thread/INFO]: <Bob> Done (1s)')).toBeUndefined()
    expect(parseServerLine('[12:00:00] [Server thread/INFO]: Preparing spawn area: 50%')).toBeUndefined()
  })

  it('is not fooled by a chat message that imitates the log', () => {
    const chat = (text: string) => parseServerLine(`[12:00:00] [Server thread/INFO]: <Bob> x]: ${text}`)
    expect(chat('Stopping server')).toBeUndefined()
    expect(chat('ThreadedAnvilChunkStorage: All dimensions are saved')).toBeUndefined()
    expect(chat('Eve joined the game')).toBeUndefined()
  })

  it('reads where a player connected from', () => {
    const line = '[01:51:16] [Server thread/INFO] [net.minecraft.server.players.PlayerList/]: Ana[/[::1]:56817] logged in with entity id 1745 at (0, 0, 0)'
    expect(parseServerLine(line)).toEqual({ kind: 'connected', playerName: 'Ana', address: '::1' })
  })

  it('reads how far behind the server fell, but not from chat', () => {
    const message = "Can't keep up! Is the server overloaded? Running 2500ms or 50 ticks behind"
    expect(parseServerLine(`[18dez.2026 10:00:00.000] [Server thread/WARN] [net.minecraft.server.MinecraftServer/]: ${message}`)).toEqual({ kind: 'tick-delay', millis: 2500, ticks: 50 })
    expect(parseServerLine(`[12:00:00] [Server thread/INFO]: <Bob> ${message}`)).toBeUndefined()
  })

  it('notices a server that gave up while starting', () => {
    const line = '[11dez.2026 01:06:41.852] [main/ERROR] [net.minecraft.server.Main/FATAL]: Failed to start the minecraft server'
    expect(parseServerLine(line)).toEqual({ kind: 'failure', failure: 'boot-failed' })
  })
})

describe('relay', () => {
  it('reads the relay address and a player who came through it', () => {
    expect(parseServerLine('[10:00:00] [e4mc/INFO] [e4mc/]: Domain assigned: ana.br.e4mc.link')).toEqual({ kind: 'relayed', address: 'ana.br.e4mc.link' })
    expect(parseServerLine('[10:00:00] [Server thread/INFO] [minecraft/PlayerList]: Ana[QuicStreamAddress{streamId=0}] logged in with entity id 1 at (0, 0, 0)')).toMatchObject({ kind: 'connected', playerName: 'Ana' })
  })
})

describe('logins by route', () => {
  const login = (address: string) => `[01:00:00] [Server thread/INFO] [minecraft/PlayerList]: Ana[${address}] logged in with entity id 1 at (0, 0, 0)`

  it('reads Radmin and relay logins, and not a LAN host', () => {
    expect(parseServerLine(login('/26.1.2.3:5000'))).toEqual({ kind: 'connected', playerName: 'Ana', address: '26.1.2.3' })
    expect(parseServerLine(login('QuicStreamAddress{streamId=0}'))).toEqual({ kind: 'connected', playerName: 'Ana', address: 'QuicStreamAddress{streamId=0}' })
    expect(parseServerLine(login('local:E:6d9f2151'))).toBeUndefined()
  })
})

describe('a connection over IPv6', () => {
  it('reads as a plain address, so the host on localhost is not taken for a stranger', () => {
    const line = '[14dez.2026 08:18:34.021] [Server thread/INFO] [net.minecraft.server.players.PlayerList/]: Tetrizs[/[::1]:54095] logged in with entity id 1667 at (1.0, 2.0, 3.0)'
    expect(parseServerLine(line)).toEqual({ kind: 'connected', playerName: 'Tetrizs', address: '::1' })
  })
})
