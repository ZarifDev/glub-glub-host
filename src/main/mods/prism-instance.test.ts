import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { renamePrismInstance, savePrismInstance, type PrismInstance } from './prism-instance'

const instance: PrismInstance = {
  id: 'glub-glub-ana-ilha',
  name: 'Ilha',
  minecraftVersion: '1.20.1',
  pack: { loader: 'forge', loaderVersion: '47.4.20', files: [] },
  memoryMb: 4096
}

describe('Prism instance', () => {
  it('is only made where Prism exists, and keeps the settings the player changed', async () => {
    const prismDir = await mkdtemp(join(tmpdir(), 'prism-'))
    expect(await savePrismInstance(prismDir, instance)).toBeUndefined()
    await writeFile(join(prismDir, 'prismlauncher.cfg'), '[General]\r\nInstanceDir=jogos\r\n')
    const folder = join(prismDir, 'jogos', instance.id)
    expect(await savePrismInstance(prismDir, instance)).toBe(join(folder, 'minecraft'))
    expect(await readFile(join(folder, 'mmc-pack.json'), 'utf8')).toContain('net.minecraftforge')
    await writeFile(join(folder, 'instance.cfg'), 'name=Minha')
    const versions = await readFile(join(folder, 'mmc-pack.json'), 'utf8')
    const extended = versions.replace('"components": [', '"components": [{ "uid": "org.lwjgl3" },').replace('"components":[', '"components":[{"uid":"org.lwjgl3"},')
    await writeFile(join(folder, 'mmc-pack.json'), extended)
    await savePrismInstance(prismDir, instance)
    expect(await readFile(join(folder, 'instance.cfg'), 'utf8')).toBe('name=Minha')
    expect(await readFile(join(folder, 'mmc-pack.json'), 'utf8')).toBe(extended)
    await renamePrismInstance(prismDir, { owner: 'ana', name: 'ilha' }, { owner: 'ana', name: 'Vila' })
    expect(await readFile(join(prismDir, 'jogos', 'glub-glub-ana-vila', 'instance.cfg'), 'utf8')).toBe('name=Vila')
    await rm(prismDir, { recursive: true })
  })
})
