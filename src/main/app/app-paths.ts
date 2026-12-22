import { app } from 'electron'
import { join } from 'node:path'
import type { WorldRepo } from '../../shared/contract'

const userData = (): string => app.getPath('userData')

export const getRuntimeDir = (): string => join(userData(), 'runtime')
export const getProfilePath = (): string => join(userData(), 'profile.json')
export const getWindowPlacementPath = (): string => join(userData(), 'window-placement.json')
export const getServerAvailabilityPath = (): string => join(userData(), 'server-availability.json')
export const getTokenPath = (): string => join(userData(), 'github-token.bin')
export const getGoogleTokenPath = (): string => join(userData(), 'google-token.bin')
export const getAutoInstallMarkPath = (): string => join(userData(), 'auto-installed-version')
export const getServerPidPath = (): string => join(userData(), 'server.pid')

/** One folder per group, so switching groups never mixes two worlds. */
export const getServerDir = ({ owner, name }: WorldRepo): string =>
  join(userData(), 'servers', owner.toLowerCase(), name.toLowerCase())
