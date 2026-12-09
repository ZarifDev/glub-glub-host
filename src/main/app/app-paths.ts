import { app } from 'electron'
import { join } from 'node:path'
import type { WorldRepo } from '../../shared/contract'

export const EASYTIER_CORE_FILE = 'easytier-core.exe'
const EASYTIER_CLI_FILE = 'easytier-cli.exe'

const userData = (): string => app.getPath('userData')

export const getRuntimeDir = (): string => join(userData(), 'runtime')
export const getProfilePath = (): string => join(userData(), 'profile.json')
export const getTokenPath = (): string => join(userData(), 'github-token.bin')
export const getServerPidPath = (): string => join(userData(), 'server.pid')
export const getNetworkPidPath = (): string => join(userData(), 'network.pid')

/** One folder per group, so switching groups never mixes two worlds. */
export const getServerDir = ({ owner, name }: WorldRepo): string =>
  join(userData(), 'servers', owner.toLowerCase(), name.toLowerCase())

/** extraResources in the installer; in development `npm run fetch:easytier` fills the same folder in the project. */
const getEasyTierDir = (): string =>
  app.isPackaged ? join(process.resourcesPath, 'easytier') : join(app.getAppPath(), 'resources', 'easytier')

export const getEasyTierCorePath = (): string => join(getEasyTierDir(), EASYTIER_CORE_FILE)
export const getEasyTierCliPath = (): string => join(getEasyTierDir(), EASYTIER_CLI_FILE)
