import { describe, expect, it } from 'vitest'
import { findAbsentMods, findClientModLists } from './missing-mods'

const list = (mods: string) => `[x] [Netty/DEBUG] [net/]: Received client connection with modlist [${mods}]`
const login = (name: string) => `[x] [Server thread/INFO] [net/]: ${name}[/1.2.3.4:5] logged in with entity id 1 at (0, 0, 0)`
const refusal = '[x] [Server thread/INFO] [net/]: GameProfile@1[name=Bia] (/1.2.3.4:5) lost connection: Connection closed - mismatched mod channel list'

describe('findClientModLists', () => {
  it('reads the list that came with that login', () => {
    const log = [list('a, b'), login('Ana'), list('a'), login('Bia')].join('\r\n')
    expect(findClientModLists(log, 'Bia')).toEqual([['a']])
    expect(findClientModLists(log, 'Ana')).toEqual([['a', 'b']])
  })

  it('forgets the list of a game the server refused', () => {
    const log = [list('a'), refusal, list('a, b'), login('Ana')].join('\n')
    expect(findClientModLists(log, 'Ana')).toEqual([['a', 'b']])
  })

  it('answers every list when two games arrived at once', () => {
    const log = [list('a'), list('b'), login('Ana'), login('Bia')].join('\n')
    expect(findClientModLists(log, 'Ana')).toEqual([['a'], ['b']])
    expect(findClientModLists(log, 'Bia')).toEqual([['a'], ['b']])
  })
})

describe('findAbsentMods', () => {
  it('asks only for what no candidate list has', () => {
    expect(findAbsentMods([['a'], ['b']], [['a'], []])).toEqual(['b'])
  })
})

describe('a LAN host', () => {
  it('keeps their own mod list away from the next player', () => {
    const log = [
      '[x] [y]: Received client connection with modlist [create, jei]',
      '[x] [y]: Tetrizs[local:E:6d9f2151] logged in with entity id 1 at (0, 0, 0)',
      '[x] [y]: Received client connection with modlist [jei]',
      '[x] [y]: Ana[/26.1.2.3:5000] logged in with entity id 2 at (0, 0, 0)'
    ].join('\n')
    expect(findClientModLists(log, 'Ana')).toEqual([['jei']])
  })
})

describe('a player who came through the relay', () => {
  it('has their own mod list checked', () => {
    const log = [
      '[x] [y]: Received client connection with modlist [jei]',
      '[x] [y]: Ana[QuicStreamAddress{streamId=0}] logged in with entity id 2 at (0, 0, 0)'
    ].join('\n')
    expect(findClientModLists(log, 'Ana')).toEqual([['jei']])
  })
})
