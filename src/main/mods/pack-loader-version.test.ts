import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readPackLoaderVersion } from './pack-loader-version'

describe('readPackLoaderVersion', () => {
  it('takes the version the instance was made for', async () => {
    const instance = await mkdtemp(join(tmpdir(), 'instance-'))
    const components = [{ uid: 'net.minecraftforge', version: '47.4.20' }]
    await writeFile(join(instance, 'mmc-pack.json'), JSON.stringify({ components }))
    expect(await readPackLoaderVersion(join(instance, 'minecraft'), 'forge')).toBe('47.4.20')
    expect(await readPackLoaderVersion(join(instance, 'minecraft'), 'fabric')).toBeUndefined()
    await rm(instance, { recursive: true, force: true })
  })
})
