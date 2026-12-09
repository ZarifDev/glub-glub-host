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
})
