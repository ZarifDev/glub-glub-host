import { basename, dirname, join } from 'node:path'
import type { RuntimePaths } from '../../../shared/contract'

// The server always writes its name cache into the universe folder, which here is the saves folder.
const USER_CACHE_FILE = 'usercache.json'

// The server community's usual G1 settings, for shorter pauses. Its advice to reserve all the memory up front is left
// out, because this PC is also running the host's game.
const PAUSE_TUNING_FLAGS = [
  '-XX:+UnlockExperimentalVMOptions',
  '-XX:+UseG1GC',
  '-XX:+ParallelRefProcEnabled',
  '-XX:MaxGCPauseMillis=200',
  '-XX:+DisableExplicitGC',
  '-XX:+PerfDisableSharedMem',
  '-XX:G1HeapRegionSize=8M',
  '-XX:G1NewSizePercent=30',
  '-XX:G1MaxNewSizePercent=40',
  '-XX:G1ReservePercent=20',
  '-XX:G1HeapWastePercent=5',
  '-XX:G1MixedGCCountTarget=4',
  '-XX:G1MixedGCLiveThresholdPercent=90',
  '-XX:G1RSetUpdatingPauseTimePercent=5',
  '-XX:InitiatingHeapOccupancyPercent=15',
  '-XX:SurvivorRatio=32',
  '-XX:MaxTenuringThreshold=1'
]

// Java spent most of the opening fully optimizing code that only runs while mods load. Asking for four times its usual
// evidence first opened a 396-mod server in 64 s instead of 80 s; ten times was no better.
const OPENING_TUNING_FLAGS = [
  '-XX:Tier4InvocationThreshold=20000',
  '-XX:Tier4MinInvocationThreshold=2400',
  '-XX:Tier4CompileThreshold=60000',
  '-XX:Tier4BackEdgeThreshold=160000'
]

export interface ServerLaunch {
  runtime: RuntimePaths
  memoryMb: number
  serverDir: string
  worldDir: string
}

/** --universe and --world point the server at the saves folder; server.properties stays in the working folder. */
export const serverArguments = ({ runtime, memoryMb, worldDir }: ServerLaunch): string[] => [
  `-Xmx${memoryMb}M`,
  ...PAUSE_TUNING_FLAGS,
  ...OPENING_TUNING_FLAGS,
  ...runtime.launchArgs,
  '--nogui',
  '--universe',
  dirname(worldDir),
  '--world',
  basename(worldDir)
]

/** A disposable cache: removed after each run so the saves folder holds only worlds. */
export const universeUserCache = ({ worldDir }: ServerLaunch): string => join(dirname(worldDir), USER_CACHE_FILE)
