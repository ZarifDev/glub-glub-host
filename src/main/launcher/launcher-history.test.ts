import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, it } from 'vitest'
import { pickLauncher, readLauncherHistory } from './launcher-history'

it('compares official, Prism and CurseForge play times and ignores newer launchers that are not installed', async () => {
  const root = await mkdtemp(join(tmpdir(), 'launcher-history-'))
  const lastUsed = (day: number) => new Date(Date.UTC(2026, 0, day))
  const write = async (path: string, contents: string) => {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, contents)
  }

  try {
    const prismInstances = join(root, 'custom-prism')
    const curseRoot = join(root, 'custom-curse')
    const curseInstance = join(curseRoot, 'Instances', 'Pack')
    await write(join(root, 'PrismLauncher', 'prismlauncher.cfg'), `InstanceDir=${prismInstances}\n`)
    await write(join(prismInstances, 'Pack', 'instance.cfg'), `lastLaunchTime=${lastUsed(3).getTime()}\n`)
    await write(join(root, 'CurseForge', 'storage.json'), JSON.stringify({ 'minecraft-settings': { minecraftRoot: curseRoot } }))
    await write(join(curseInstance, 'minecraftinstance.json'), JSON.stringify({ lastPlayed: lastUsed(4) }))
    const curseLog = join(curseInstance, 'logs', 'latest.log')
    await write(curseLog, 'Minecraft')
    await utimes(curseLog, lastUsed(5), lastUsed(5))
    await write(join(root, '.minecraft', 'launcher_profiles_microsoft_store.json'), JSON.stringify({
      profiles: { pack: { gameDir: curseInstance, lastUsed: lastUsed(2) } }
    }))

    const history = await readLauncherHistory(root)
    expect(history).toEqual({ prism: lastUsed(3).getTime(), curseforge: lastUsed(5).getTime(), minecraft: lastUsed(2).getTime() })
    expect(pickLauncher(['minecraft', 'prism', 'curseforge'], history)).toBe('curseforge')
    expect(pickLauncher(['minecraft', 'prism'], history)).toBe('prism')
    expect(pickLauncher(['minecraft', 'curseforge'], {})).toBe('minecraft')
    expect(pickLauncher([], history)).toBeUndefined()
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
