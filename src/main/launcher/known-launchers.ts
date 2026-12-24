import { join } from 'node:path'
import type { LauncherShortcut } from '../../shared/contract'
import { getRuntimeDir } from '../app/app-paths'
import { readOwnJson, writeJsonAtomic } from '../storage/stored-file'

const knownLaunchersPath = (): string => join(getRuntimeDir(), 'launchers.json')

/** The launchers found the last time, icons included: they rarely change, and looking takes seconds. */
export const readKnownLaunchers = (): Promise<LauncherShortcut[] | undefined> => readOwnJson<LauncherShortcut[]>(knownLaunchersPath())

export const saveKnownLaunchers = (found: LauncherShortcut[]): Promise<void> => writeJsonAtomic(knownLaunchersPath(), found)
