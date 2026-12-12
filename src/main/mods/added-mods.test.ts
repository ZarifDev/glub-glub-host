import { describe, expect, it } from 'vitest'
import { dropUnusedDependencies, findDependent, keepNeeded, missingIds, withFreeName, type ListedMod } from './added-mods'
import { isInVersionRange } from './version-range'

const mod = (id: string, { sha1 = id, requires = [] as string[], isDependency = false, embedded = [] as string[] } = {}): ListedMod => ({
  file: { name: `${id}.jar`, sha1: sha1.padEnd(40, '0'), size: 1, url: 'https://example.test', isClientOnly: false, isDependency },
  jar: { modIds: [id], providedIds: [id, ...embedded], requires }
})
const idsOf = (mods: ListedMod[]) => mods.map(({ jar }) => jar.modIds[0])

describe('added mods', () => {
  it('lets the pack win over an added mod it now brings, and the newest pick win over an older one', () => {
    const kept = keepNeeded([mod('jei')], [mod('jei', { sha1: 'old' }), mod('map', { sha1: 'v1' }), mod('map', { sha1: 'v2' })])
    expect(kept.map(({ file }) => file.sha1.slice(0, 2))).toEqual(['v2'])
  })

  it('accepts a mod whose library the pack only carries inside another jar', () => {
    expect(missingIds([mod('create', { embedded: ['flywheel'] })], [mod('addon', { requires: ['create', 'flywheel', 'curios'] })])).toEqual(['curios'])
  })

  it('keeps a pulled-in library only while a picked mod reaches it', () => {
    const library = mod('lib', { isDependency: true, requires: ['base'] })
    const base = mod('base', { isDependency: true })
    expect(idsOf(dropUnusedDependencies([mod('map', { requires: ['lib'] }), library, base]))).toEqual(['map', 'lib', 'base'])
    expect(dropUnusedDependencies([library, base])).toEqual([])
  })

  it('tells which picked mod needs the one being taken out', () => {
    const added = [mod('lib'), mod('map', { requires: ['lib'] })]
    expect(findDependent(added, added[0].file.sha1)).toBe(added[1])
    expect(findDependent(added, added[1].file.sha1)).toBeUndefined()
  })

  it('renames a jar whose name is taken', () => {
    const [first, second] = [mod('a', { sha1: 'one' }).file, { ...mod('a', { sha1: 'two' }).file }]
    expect(withFreeName(second, [first]).name).toBe('two00000-a.jar')
  })

  it('reads the version ranges mods declare', () => {
    expect(isInVersionRange('1.20.1', '[1.20,1.21)')).toBe(true)
    expect(isInVersionRange('1.20.1', '[1.20.1]')).toBe(true)
    expect(isInVersionRange('1.20.1', '[1.18,1.19),[1.21,)')).toBe(false)
    expect(isInVersionRange('1.20.1', '1.19')).toBe(true)
  })
})
