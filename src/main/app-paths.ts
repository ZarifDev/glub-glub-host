import { app } from 'electron'
import { join } from 'node:path'

export const getRuntimeDir = (): string => join(app.getPath('userData'), 'runtime')
export const getServerDir = (): string => join(app.getPath('userData'), 'server')
export const getProfilePath = (): string => join(app.getPath('userData'), 'profile.json')
export const getTokenPath = (): string => join(app.getPath('userData'), 'github-token.bin')
