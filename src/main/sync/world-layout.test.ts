import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { localPathOf } from './world-layout'

describe('localPathOf', () => {
  it('maps world/ to the saves folder and the rest to the server folder', () => {
    const layout = { serverDir: join('C:', 'servidor'), worldDir: join('C:', 'saves', 'amigos') }
    expect(localPathOf(layout, 'world/region/r.0.0.mca')).toBe(join('C:', 'saves', 'amigos', 'region', 'r.0.0.mca'))
    expect(localPathOf(layout, 'server.properties')).toBe(join('C:', 'servidor', 'server.properties'))
    expect(localPathOf(layout, 'worldedit.json')).toBe(join('C:', 'servidor', 'worldedit.json'))
  })
})
