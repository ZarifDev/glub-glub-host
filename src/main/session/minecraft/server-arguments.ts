import { basename, dirname } from 'node:path'
import type { RuntimePaths } from '../../../shared/contract'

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
