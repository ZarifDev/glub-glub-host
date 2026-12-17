import { describe, expect, it } from 'vitest'
import { keepLatest } from './latest-value'

describe('state sent to the screens', () => {
  it('reaches a screen opened after it was sent, until that screen closes', () => {
    let send: (value: string) => void = () => undefined
    const subscribe = keepLatest<string>((receive) => (send = receive))
    send('idle')
    const seen: string[] = []

    const close = subscribe((value) => seen.push(value))
    send('hosting')
    close()
    send('stopping')

    expect(seen).toEqual(['idle', 'hosting'])
  })

  it('replays the last status of every server when opening a screen', () => {
    type Update = { repo: string; phase: string }
    let send: (value: Update) => void = () => undefined
    const subscribe = keepLatest<Update>((receive) => (send = receive), ({ repo }) => repo)
    send({ repo: 'mundo', phase: 'checking' })
    send({ repo: 'casa', phase: 'open' })
    send({ repo: 'mundo', phase: 'error' })
    const seen: Update[] = []
    subscribe((update) => seen.push(update))()
    expect(seen).toEqual([{ repo: 'mundo', phase: 'error' }, { repo: 'casa', phase: 'open' }])
  })
})
