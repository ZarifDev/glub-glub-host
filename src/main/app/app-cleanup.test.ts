import { mkdir, mkdtemp, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { makeWorkFolder, MIN_AGE_MS } from '../storage/work-folder'
import { cleanApp, discardInstalledDuplicate, pickRuntimeLeftovers, type CleanupPlan, type RuntimeNeeds } from './app-cleanup'

const AGENT = 'glub-lan-agent-854eae73.jar'
const RELAY = 'e4mc-forge-6.2.3.jar'
const needs: RuntimeNeeds = { minecraftVersions: ['1.20.1'], javaMajors: [17], loaderBuilds: ['1.20.1-47.4.20'], isRelayNeeded: true }
const RUNTIME = [
  AGENT,
  'glub-lan-agent-7fafe243.jar',
  'forge-1.20.1-47.4.20-installer.jar',
  'forge-1.20.1-47.4.20-installer.jar.log',
  'forge-1.20.1-47.2.0-installer.jar',
  'neoforge-1.21.1-21.1.9-installer.jar',
  'quilt-server-1.21.1-0.26.4',
  'fabric-server-1.21-0.16.jar',
  'server-1.20.1.jar',
  'server-1.20.1.jar.release.json',
  'server-26.2.jar',
  'server-26.2.jar.release.json',
  'java-17',
  'java-25',
  'java-21.zip',
  'java-21.extracting',
  'easytier-2.6.4',
  RELAY,
  'lan-names-1.20.1-forge-0a1b2c3d.txt',
  'lan-names-1.21.1-vanilla-0a1b2c3d.txt',
  'version-manifest.json',
  'mod-digests.json',
  'something-else.bin'
]

describe('pickRuntimeLeftovers', () => {
  it('picks what no group uses and keeps what one does', () => {
    expect(pickRuntimeLeftovers(RUNTIME, { needs, lanAgentCopy: AGENT, relayModFile: RELAY }).sort()).toEqual(
      [
        'glub-lan-agent-7fafe243.jar',
        'forge-1.20.1-47.4.20-installer.jar.log',
        'forge-1.20.1-47.2.0-installer.jar',
        'neoforge-1.21.1-21.1.9-installer.jar',
        'quilt-server-1.21.1-0.26.4',
        'fabric-server-1.21-0.16.jar',
        'server-26.2.jar',
        'server-26.2.jar.release.json',
        'lan-names-1.21.1-vanilla-0a1b2c3d.txt',
        'java-25',
        'java-21.zip',
        'java-21.extracting',
        'easytier-2.6.4'
      ].sort()
    )
  })

  it('keeps everything tied to a version when the groups are unknown, and every agent copy when the current one is', () => {
    const picked = pickRuntimeLeftovers(RUNTIME, { relayModFile: RELAY })
    expect(picked.sort()).toEqual(['forge-1.20.1-47.4.20-installer.jar.log', 'java-21.zip', 'java-21.extracting', 'easytier-2.6.4'].sort())
  })

  it('drops the relay only when no group can use it', () => {
    expect(pickRuntimeLeftovers([RELAY], { needs: { ...needs, isRelayNeeded: false }, relayModFile: RELAY })).toEqual([RELAY])
  })
})

describe('cleanApp', () => {
  let root: string
  const now = Date.now() + 2 * MIN_AGE_MS
  const at = (...parts: string[]) => join(root, ...parts)
  const make = async (path: string, isFolder = false) => {
    if (isFolder) await mkdir(join(path, 'bin'), { recursive: true })
    else {
      await mkdir(join(path, '..'), { recursive: true })
      await writeFile(path, 'x')
    }
  }
  const planOf = (change: Partial<CleanupPlan> = {}): CleanupPlan => ({
    runtimeDir: at('runtime'),
    needs,
    lanAgentCopy: AGENT,
    relayModFile: RELAY,
    updater: { dir: at('updater'), appVersion: '0.1.60' },
    logsDir: at('logs'),
    userDataDir: root,
    modsDirs: [at('game', 'mods')],
    stateDirs: [at('state')],
    gameDirs: [at('game')],
    tempDir: at('temp'),
    isBusy: () => false,
    now,
    ...change
  })

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'cleanup-'))
    for (const name of RUNTIME) await make(at('runtime', name), !name.includes('.') || name === 'java-21.extracting' || name.startsWith('easytier') || name.startsWith('quilt-server'))
    await make(at('updater', 'installer.exe'))
    await make(at('updater', 'current.blockmap'))
    await mkdir(at('updater', 'pending'), { recursive: true })
    await writeFile(at('updater', 'pending', 'update-info.json'), JSON.stringify({ fileName: 'GlubGlubHost-Setup-0.1.58.exe' }))
    await make(at('updater', 'pending', 'GlubGlubHost-Setup-0.1.58.exe'))
    await make(at('updater', 'pending', 'notes'))
    await make(at('logs', 'easytier.log'))
    await make(at('logs', 'main.log'))
    await make(at('network.pid'))
    await make(at('profile.json'))
    await make(at('profile.json.partial'))
    for (const name of ['a.jar', 'a.jar.partial', 'b.jar.glub-link', 'notes.partial']) await make(at('game', 'mods', name))
    for (const name of ['options.txt', 'options.txt.partial', 'glub-glub-mods.json.damaged', 'glub-glub-extras.zip', 'mymod.partial']) await make(at('game', name))
    for (const name of ['sync-state.json', 'hash-cache.json.partial', 'rejected-mods.json.damaged']) await make(at('state', name))
    await make(at('state', 'staging', 'world', 'level.dat'))
    await make(at('state', 'backups', '2026-12-15T03-52-00', 'level.dat'))
    for (const name of ['glub-glub-tunnel', 'glub-snapshot-x1y2z3', 'other-app']) await make(at('temp', name), true)
    await makeWorkFolder('jar', at('temp'))
    const interrupted = await makeWorkFolder('download', at('temp'))
    await rename(interrupted, interrupted + '.removing')
    await makeWorkFolder('snapshot', at('temp'))
    await makeWorkFolder('radmin', at('temp'))
    await make(at('temp', 'Radmin_VPN_1.4.4642.1.exe'))
  })

  afterEach(() => rm(root, { recursive: true, force: true }))

  const left = async (...parts: string[]) => (await readdir(at(...parts))).sort()

  it('removes only the app leftovers and keeps everything else', async () => {
    await cleanApp(planOf())
    expect(await left('runtime')).toEqual(
      [AGENT, 'forge-1.20.1-47.4.20-installer.jar', 'server-1.20.1.jar', 'server-1.20.1.jar.release.json', 'java-17', RELAY, 'lan-names-1.20.1-forge-0a1b2c3d.txt', 'version-manifest.json', 'mod-digests.json', 'something-else.bin'].sort()
    )
    expect(await left('updater', 'pending')).toEqual(['notes', 'update-info.json'])
    expect(await left('logs')).toEqual(['main.log'])
    expect(await left('game', 'mods')).toEqual(['a.jar', 'notes.partial'])
    expect(await left('game')).toEqual(['mods', 'mymod.partial', 'options.txt', 'options.txt.partial'])
    expect(await left('state')).toEqual(['backups', 'staging', 'sync-state.json'])
    expect(await left('state', 'backups')).toEqual(['2026-12-15T03-52-00'])
    expect(await left('temp')).toEqual(['Radmin_VPN_1.4.4642.1.exe', 'glub-glub-tunnel', 'glub-snapshot-x1y2z3', 'other-app'])
    expect((await left('.')).filter((name) => name.startsWith('profile') || name === 'network.pid')).toEqual(['profile.json', 'profile.json.partial'])
  })

  it('keeps unrelated names and directories posing as files, and nothing half written of its own', async () => {
    await make(at('game', 'mods', 'world.jar.partial'), true)
    await make(at('temp', 'glub-glub-mods-personal'), true)
    await make(at('state', 'pending-mods.json.damaged'))
    await make(at('state', 'sync-state.json.partial'))
    await cleanApp(planOf())
    expect(await left('game', 'mods')).toContain('world.jar.partial')
    expect(await left('temp')).toContain('glub-glub-mods-personal')
    expect(await left('state')).not.toContain('pending-mods.json.damaged')
    expect(await left('state')).not.toContain('sync-state.json.partial')
    expect(pickRuntimeLeftovers(['notes.partial', 'mine.removing', 'easytier-personal', 'save.damaged'], { needs, relayModFile: RELAY })).toEqual([])
  })

  it('skips redirected mod folders and a redirected staging area', async () => {
    const personal = at('personal')
    await make(join(personal, 'a.jar.partial'))
    const redirected = at('redirected')
    await symlink(personal, redirected, 'junction')
    await cleanApp(planOf({ modsDirs: [redirected] }))
    expect(await left('personal')).toEqual(['a.jar.partial'])
    expect(await left('redirected')).toEqual(['a.jar.partial'])
  })

  it('keeps unmarked temp folders, nested saves and junctions inside leftovers', async () => {
    await make(at('temp', 'glub-glub-jar-a1b2c3', 'notes'))
    await make(at('runtime', 'java-25', 'nested', 'playerdata', 'a.dat'))
    await symlink(at('game'), at('runtime', 'java-21.extracting', 'linked'), 'junction')
    await cleanApp(planOf())
    expect(await left('temp', 'glub-glub-jar-a1b2c3')).toEqual(['notes'])
    expect(await left('runtime', 'java-25', 'nested', 'playerdata')).toEqual(['a.dat'])
    expect(await left('runtime', 'java-21.extracting')).toContain('linked')
  })

  it('requires a work marker to discard interrupted Java downloads', async () => {
    const runtime = at('runtime')
    const marked = await makeWorkFolder('java', runtime)
    const unmarked = 'glub-glub-java-a1b2c3'
    await make(join(runtime, unmarked, 'personal'))
    expect(await cleanApp(planOf())).toContain(marked)
    expect(await left('runtime', unmarked)).toEqual(['personal'])
  })

  it('removes nothing that is recent', async () => {
    expect(await cleanApp(planOf({ now: Date.now() }))).toEqual([])
    expect(await left('runtime')).toHaveLength(RUNTIME.length)
  })

  it('removes nothing once something starts', async () => {
    expect(await cleanApp(planOf({ isBusy: () => true }))).toEqual([])
  })

  it('stops mid-pass and leaves the remaining files for another pass', async () => {
    let checks = 0
    const removed = await cleanApp(planOf({ isBusy: () => ++checks > 8 }))
    expect(removed.length).toBeGreaterThan(0)
    expect(await left('game', 'mods')).toContain('b.jar.glub-link')
    await cleanApp(planOf())
    expect(await cleanApp(planOf())).toEqual([])
  })

  it('discards only the identical pending installer for the running version', async () => {
    const dir = at('updater')
    const installer = 'GlubGlubHost-Setup-0.1.58.exe'
    const current = { dir, appVersion: '0.1.58' }
    await discardInstalledDuplicate({ dir, appVersion: '0.1.57' })
    await discardInstalledDuplicate({ dir, appVersion: '0.1.59' })
    expect(await left('updater', 'pending')).toContain(installer)
    await writeFile(join(dir, 'installer.exe'), 'y')
    await discardInstalledDuplicate(current)
    expect(await left('updater', 'pending')).toContain(installer)
    await cleanApp(planOf({ updater: current }))
    expect(await left('updater', 'pending')).toContain(installer)
    await writeFile(join(dir, 'installer.exe'), 'x')
    await discardInstalledDuplicate(current)
    expect(await left('updater', 'pending')).toEqual(['notes', 'update-info.json'])
    expect(await left('updater')).toContain('installer.exe')
  })

  it('keeps an update not yet installed', async () => {
    await cleanApp(planOf({ updater: { dir: at('updater'), appVersion: '0.1.57' } }))
    expect(await left('updater', 'pending')).toContain('GlubGlubHost-Setup-0.1.58.exe')
  })

  it('does not treat a missing installer as a verified duplicate', async () => {
    const updater = { dir: at('updater'), appVersion: '0.1.58' }
    await rm(join(updater.dir, 'installer.exe'))
    await discardInstalledDuplicate(updater)
    await cleanApp(planOf({ updater }))
    expect(await left('updater', 'pending')).toContain('GlubGlubHost-Setup-0.1.58.exe')
  })

  it('preserves the installer when the updater starts during verification', async () => {
    const updater = { dir: at('updater'), appVersion: '0.1.58' }
    let checks = 0
    const result = await discardInstalledDuplicate(updater, { now, isBusy: () => ++checks > 1 })
    expect(checks).toBeGreaterThan(1)
    expect(result).toBeUndefined()
    expect(await left('updater', 'pending')).toContain('GlubGlubHost-Setup-0.1.58.exe')
  })

  it('takes away the folder of a server no group uses any more', async () => {
    await make(at('runtime', 'quilt-server-1.19.2-0.20.0', 'server.jar'))
    await cleanApp(planOf())
    expect(await left('runtime')).not.toContain('quilt-server-1.19.2-0.20.0')
  })

  it('finishes interrupted runtime removals but leaves unconfirmed uploads and unrelated folders alone', async () => {
    await make(at('runtime', 'java-21.removing'), true)
    await make(at('state', 'staging.removing', 'world', 'level.dat'))
    await make(at('updater', 'pending.removing', 'old.exe'))
    await cleanApp(planOf())
    expect(await left('runtime')).not.toContain('java-21.removing')
    expect(await left('updater', 'pending.removing')).toEqual(['old.exe'])
    expect(await left('state')).toContain('staging.removing')
    expect(await left('updater', 'pending')).toEqual(['notes', 'update-info.json'])
  })
})
