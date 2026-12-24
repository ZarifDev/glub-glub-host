import { expect, it } from 'vitest'
import { findMetadata, METADATA_ENTRIES, parseForgeMetadata, parseQuiltMetadata } from './mod-metadata'
import { loadersOf } from './pack-loader-version'

it('reads what NeoForge calls required, written or left out', () => {
  const block = (id: string, type?: string) => `[[dependencies.a]]\nmodId="${id}"\n${type ? `type="${type}"\n` : ''}side="BOTH"\n`
  const { provides, requires } = parseForgeMetadata(`[[mods]]\nmodId="a"\n${block('um', 'required')}${block('dois', 'optional')}${block('tres')}${block('quatro', 'incompatible')}`)
  expect(provides).toEqual(['a'])
  expect(requires).toEqual(['um', 'tres'])
})

it('reads what a Quilt mod declares', () => {
  const declared = parseQuiltMetadata(JSON.stringify({
    quilt_loader: { id: 'mapa', metadata: { name: 'Mapa' }, provides: ['mapa_velho'], depends: ['quilt_loader', { id: 'grupo:base' }, { id: 'extra', optional: true }], jars: ['META-INF/jars/a.jar'] },
    minecraft: { environment: 'client' }
  }))
  expect(declared).toMatchObject({ title: 'Mapa', provides: ['mapa', 'mapa_velho'], requires: ['quilt_loader', 'base'], isClientOnly: true, embedded: ['META-INF/jars/a.jar'] })
})

it('tells who a jar is for, also when it is for several or from the first days of NeoForge', async () => {
  const jar = (files: Record<string, string>) => async (entry: string) => files[entry] ?? ''
  expect(await loadersOf(jar({ 'META-INF/neoforge.mods.toml': '[[mods]]\nmodId="a"', 'fabric.mod.json': '{"id":"a"}' }))).toEqual(['neoforge', 'fabric'])
  expect(await loadersOf(jar({ 'META-INF/mods.toml': '[[mods]]\nmodId="a"\n[[dependencies.a]]\nmodId="neoforge"\nmandatory=true' }))).toEqual(['neoforge'])
  expect(await loadersOf(jar({ 'mcmod.info': '[]' }))).toEqual(['forge'])
  expect(await loadersOf(jar({}))).toEqual([])
  expect((await findMetadata(jar({ 'fabric.mod.json': '{"id":"a"}' }), METADATA_ENTRIES.quilt))?.metadata.provides).toEqual(['a'])
})
