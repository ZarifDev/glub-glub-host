import { describe, expect, it } from 'vitest'
import type { ModFile } from '../../shared/contract'
import { parseFabricMetadata } from './mod-metadata'
import { pickServerMods } from './server-mods'

const mod = (name: string, isClientOnly: boolean): ModFile => ({ name, isClientOnly, sha1: '', size: 0, url: '' })

const forge = (modId: string, ...dependencies: [string, string?][]): string =>
  [
    `[[mods]] #mandatory\nmodId="${modId}"`,
    ...dependencies.map(([required, side]) =>
      [`[[dependencies.${modId}]]`, `modId="${required}"`, 'mandatory=true', side ? `side="${side}"` : ''].join('\n')
    )
  ].join('\n\n')

const jars: Record<string, string> = {
  'fishing.jar': forge('fishing', ['tooltips'], ['minimap', 'CLIENT']),
  'tooltips.jar': forge('tooltips', ['tabs', 'BOTH']),
  'tabs.jar': forge('tabs'),
  'minimap.jar': forge('minimap')
}
const files = Object.keys(jars).map((name) => mod(name, name !== 'fishing.jar'))
const read = async (jar: string, entry: string) => (entry === 'META-INF/mods.toml' ? jars[jar] : '')

describe('pickServerMods', () => {
  it('brings along the screen-only mods the server demands, and no others', async () => {
    expect(await pickServerMods(files, read, [])).toEqual(['fishing.jar', 'tooltips.jar', 'tabs.jar'])
  })

  it('leaves out what the owner kept to the game', async () => {
    const marked = files.map((file) => ({ ...file, isGameOnly: file.name === 'tooltips.jar' }))
    expect(await pickServerMods(marked, read, [])).toEqual(['fishing.jar'])
  })

  it('sends a screen-only mod whose code talks to the server', async () => {
    const withChannel = async (jar: string, entry: string) =>
      jar === 'minimap.jar' && entry === '*.class' ? 'net/minecraftforge/network/NetworkRegistry' : read(jar, entry)
    expect(await pickServerMods(files, withChannel, [])).toContain('minimap.jar')
  })

  it('keeps out a mod that already crashed this server', async () => {
    expect(await pickServerMods(files, read, ['tooltips.jar'])).toEqual(['fishing.jar'])
  })

  it('reads what a Fabric mod declares', () => {
    const declared = parseFabricMetadata('{"id":"sodium","environment":"client","depends":{"fabricloader":"*"}}')
    expect(declared).toMatchObject({ provides: ['sodium'], requiresOnServer: ['fabricloader'], requires: ['fabricloader'], isClientOnly: true })
  })
})
