import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ModFile, ModPack } from '../../shared/contract'
import { findPackCopies, findWholeCopies, syncPackCopy } from './launcher-copies'

const file = (name: string, isAdded?: boolean): ModFile => ({ name, sha1: '', url: '', size: name.length, isClientOnly: false, isAdded })
const pack = (...files: ModFile[]): ModPack => ({ loader: 'forge', loaderVersion: '1', files })
// The mod's id is the file name up to the first dash.
const readerFor = () => async (jar: string) => `[[mods]]\nmodId="${jar.split('-')[0]}"`
const write = (folder: string, ...names: string[]) => Promise.all(names.map((name) => writeFile(join(folder, name), name)))

describe('launcher copies', () => {
  it('adds what is missing, switches off what clashes or was dropped and keeps the rest', async () => {
    const root = await mkdtemp(join(tmpdir(), 'copies-'))
    const [source, mods] = [join(root, 'source'), join(root, 'instance', 'mods')]
    await mkdir(source, { recursive: true })
    await mkdir(mods, { recursive: true })
    await write(source, 'base-2.jar', 'skin-1.jar')
    await write(mods, 'base-1.jar', 'own-1.jar')

    expect(await syncPackCopy(pack(file('base-2.jar'), file('skin-1.jar', true)), source, mods, readerFor)).toBe(true)
    expect((await readdir(mods)).sort()).toEqual(['base-1.jar.disabled', 'base-2.jar', 'own-1.jar', 'skin-1.jar'])
    expect(await syncPackCopy(pack(file('base-2.jar'), file('skin-1.jar', true)), source, mods, readerFor)).toBe(false)
    expect(await syncPackCopy(pack(file('base-2.jar')), source, mods, readerFor)).toBe(true)
    expect(await readdir(mods)).toContain('skin-1.jar.disabled')
    await rm(root, { recursive: true })
  })

  it('switches off another mod that does the same job', async () => {
    const root = await mkdtemp(join(tmpdir(), 'copies-'))
    const [source, mods] = [join(root, 'source'), join(root, 'instance', 'mods')]
    await mkdir(source, { recursive: true })
    await mkdir(mods, { recursive: true })
    await write(source, 'offlineskins-1.jar')
    await write(mods, 'offlineskins_reloaded-1.jar')

    const group = pack(file('offlineskins-1.jar', true))
    await syncPackCopy(group, source, mods, readerFor)
    expect((await readdir(mods)).sort()).toEqual(['offlineskins-1.jar', 'offlineskins_reloaded-1.jar.disabled'])
    // Put back by hand, with the group's one already there.
    await write(mods, 'offlineskins_reloaded-2.jar')
    expect(await syncPackCopy(group, source, mods, readerFor)).toBe(true)
    expect(await readdir(mods)).toContain('offlineskins_reloaded-2.jar.disabled')
    await rm(root, { recursive: true })
  })

  it('takes a folder for a copy only when it holds most of the pack', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'copies-'))
    await write(folder, 'a.jar', 'b.jar')
    expect(await findPackCopies(pack(file('a.jar'), file('b.jar')), [folder, join(folder, 'none')])).toEqual([folder])
    expect(await findPackCopies(pack(file('a.jar'), file('c.jar'), file('d.jar')), [folder])).toEqual([])
    await rm(folder, { recursive: true })
  })

  it('knows a mod by its content when another launcher named it differently', async () => {
    const root = await mkdtemp(join(tmpdir(), 'copies-'))
    const [source, mods] = [join(root, 'source'), join(root, 'instance', 'mods')]
    await mkdir(source, { recursive: true })
    await mkdir(mods, { recursive: true })
    await writeFile(join(source, 'curseforge-1-2.jar'), 'same bytes')
    await writeFile(join(mods, 'jei-original.jar'), 'same bytes')

    const group = pack({ ...file('curseforge-1-2.jar'), size: 10, sha1: createHash('sha1').update('same bytes').digest('hex') })
    expect(await findPackCopies(group, [mods])).toEqual([mods])
    expect(await findWholeCopies(group, [mods])).toEqual([mods])
    expect(await syncPackCopy(group, source, mods, readerFor)).toBe(false)
    expect(await readdir(mods)).toEqual(['jei-original.jar'])
    // A zeroed jar under the pack's own name goes, with the good one beside it.
    await writeFile(join(mods, 'curseforge-1-2.jar'), '')
    expect(await syncPackCopy(group, source, mods, readerFor)).toBe(true)
    expect((await readdir(mods)).sort()).toEqual(['curseforge-1-2.jar.disabled', 'jei-original.jar'])
    await rm(root, { recursive: true })
  })
})
