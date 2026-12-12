import { describe, expect, it } from 'vitest'
import { findClientModLists } from './missing-mods'

const list = (mods: string) => `[x] [Netty/DEBUG] [net/]: Received client connection with modlist [${mods}]`
const login = (name: string) => `[x] [Server thread/INFO] [net/]: ${name}[/1.2.3.4:5] logged in with entity id 1 at (0, 0, 0)`

describe('findClientModLists', () => {
  it('reads the list that came with that login', () => {
    const log = [list('a, b'), login('Ana'), list('a'), login('Bia')].join('\r\n')
    expect(findClientModLists(log, 'Bia')).toEqual([['a']])
    expect(findClientModLists(log, 'Ana')).toEqual([['a', 'b']])
  })

  it('answers every list when two games arrived at once', () => {
    const log = [list('a'), list('b'), login('Ana'), login('Bia')].join('\n')
    expect(findClientModLists(log, 'Ana')).toEqual([['a'], ['b']])
    expect(findClientModLists(log, 'Bia')).toEqual([['a'], ['b']])
  })
})
