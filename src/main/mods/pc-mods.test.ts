import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { WINDOWS_TAR } from './pack-archive'
import { listPcMods } from './pc-mods'

const forgeToml = (name: string, range: string): string =>
  `[[mods]]\nmodId="${name.replace(/\W/g, '').toLowerCase()}"\ndisplayName="${name}"\n[[dependencies.x]]\nmodId="minecraft"\nmandatory=true\nversionRange="${range}"\n`

let folder: string

async function writeJar(fileName: string, entry: string, content: string): Promise<void> {
  const source = join(folder, `${fileName}-source`)
  await mkdir(dirname(join(source, entry)), { recursive: true })
  await writeFile(join(source, entry), content)
  execFileSync(WINDOWS_TAR, ['--format', 'zip', '-cf', join(folder, fileName), '-C', source, entry])
}

describe('mods on this PC', () => {
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'glub-glub-pc-mods-'))
    await writeJar('rails.jar', 'META-INF/mods.toml', forgeToml("Steam 'n' Rails", '[1.20.1]'))
    await writeJar('newer.jar', 'META-INF/mods.toml', forgeToml('Too New', '[1.21,)'))
    await writeJar('neo.jar', 'META-INF/neoforge.mods.toml', forgeToml('Neo', '[1.20.1]'))
    await writeJar('packed.jar', 'META-INF/mods.toml', forgeToml('In Pack', '[1.20.1]'))
  })
  afterAll(() => rm(folder, { recursive: true, force: true }))

  it('offers only what the group can run and does not already have', async () => {
    const files = [{ name: 'packed.jar', sha1: 'a', size: 1, url: '', isClientOnly: false }]
    const found = await listPcMods({ loader: 'forge', loaderVersion: '47', files }, '1.20.1', [folder])
    expect(found.map((mod) => mod.name)).toEqual(["Steam 'n' Rails"])
  })
})
