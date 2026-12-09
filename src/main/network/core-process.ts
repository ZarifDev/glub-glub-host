import { spawn, type ChildProcess } from 'node:child_process'
import { EASYTIER_CORE_FILE, getNetworkPidPath } from '../app/app-paths'
import { killRecordedProcess, recordPid } from '../app/recorded-process'
import { retryDelay } from '../sync/retry-backoff'
import { getEasyTierPaths } from '../setup/easytier-runtime'
import type { CoreLaunch } from './core-launch'

/** A core that ran this long before dying starts over from the shortest retry delay. */
const STABLE_RUN_MS = 60_000

/** An orphan core would hold the RPC and listener ports, so every new core would die on start. */
export const killOrphanNetwork = (): Promise<void> => killRecordedProcess(getNetworkPidPath(), EASYTIER_CORE_FILE)

const launchKey = (launch: CoreLaunch | undefined): string => JSON.stringify(launch ?? null)

/** Keeps one easytier-core running with the latest launch, restarting it with backoff when it dies. */
export class CoreProcess {
  private child?: ChildProcess
  private launch?: CoreLaunch
  private restartTimer?: NodeJS.Timeout
  private failedRuns = 0

  /** The same launch keeps the running core; a different one restarts it; undefined stops it. */
  run(launch: CoreLaunch | undefined): void {
    if (launchKey(launch) === launchKey(this.launch)) return
    this.launch = launch
    this.failedRuns = 0
    this.stopChild()
    if (launch) this.start(launch)
  }

  private start(launch: CoreLaunch): void {
    const startedAt = Date.now()
    const child = spawn(getEasyTierPaths().core, launch.args, {
      env: { ...process.env, ...launch.env },
      stdio: 'ignore',
      windowsHide: true
    })
    this.child = child
    if (child.pid) recordPid(getNetworkPidPath(), child.pid).catch((error) => console.warn('PID da rede não gravado', error))
    child.once('error', (error) => this.onEnded(child, startedAt, error))
    child.once('exit', (code) => this.onEnded(child, startedAt, code))
  }

  /** Spawn failures fire 'error' and sometimes 'exit' too; only the first one counts. */
  private onEnded(child: ChildProcess, startedAt: number, reason: unknown): void {
    if (this.child !== child) return
    this.child = undefined
    console.warn('Rede do app caiu, nova tentativa', reason)
    this.failedRuns = Date.now() - startedAt > STABLE_RUN_MS ? 1 : this.failedRuns + 1
    this.restartTimer = setTimeout(() => {
      if (this.launch) this.start(this.launch)
    }, retryDelay(this.failedRuns))
  }

  private stopChild(): void {
    clearTimeout(this.restartTimer)
    const child = this.child
    this.child = undefined
    child?.kill()
  }
}
