import { describe, expect, it } from 'vitest'
import type { ModFile, ModPack } from '../../shared/contract'
import { isPackGameOnly, withPackSide } from './pack-side'

const file = (name: string, extra: Partial<ModFile> = {}): ModFile => ({ name, sha1: name, url: '', size: 1, isClientOnly: false, ...extra })
const pack: ModPack = { loader: 'forge', loaderVersion: '1', files: [file('do-pack'), file('avulso', { isAdded: true })] }

describe('lado do modpack', () => {
  it('marks the pack and leaves the added mods alone', () => {
    const marked = withPackSide(pack, true)
    expect(isPackGameOnly(marked)).toBe(true)
    expect(marked.files[1].isGameOnly).toBeUndefined()
    expect(isPackGameOnly(withPackSide(marked, false))).toBe(false)
  })
})
