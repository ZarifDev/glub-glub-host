import { basename, dirname, join } from 'node:path'
import type { RuntimePaths } from '../../../shared/contract'

// The server always writes its name cache into the universe folder, which here is the saves folder.
const USER_CACHE_FILE = 'usercache.json'

export interface ServerLaunch {
  runtime: RuntimePaths
  memoryMb: number
  serverDir: string
  worldDir: string
}

/** --universe and --world point the server at the saves folder; server.properties stays in the working folder. */
export const serverArguments = ({ runtime, memoryMb, worldDir }: ServerLaunch): string[] => [
  `-Xmx${memoryMb}M`,
  '-jar',
  runtime.serverJar,
  '--nogui',
  '--universe',
  dirname(worldDir),
  '--world',
  basename(worldDir)
]

/** A disposable cache: removed after each run so the saves folder holds only worlds. */
export const universeUserCache = ({ worldDir }: ServerLaunch): string => join(dirname(worldDir), USER_CACHE_FILE)
