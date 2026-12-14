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
})
