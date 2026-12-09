import { getServerPidPath } from '../../app/app-paths'
import { clearPid, killRecordedProcess, recordPid } from '../../app/recorded-process'

const JAVA_IMAGE_NAME = 'java.exe'

export const recordServerPid = (pid: number): Promise<void> => recordPid(getServerPidPath(), pid)

export const clearServerPid = (): Promise<void> => clearPid(getServerPidPath())

/** A server left running by a crashed app would hold the port and the world files. */
export const killOrphanServer = (): Promise<void> => killRecordedProcess(getServerPidPath(), JAVA_IMAGE_NAME)
