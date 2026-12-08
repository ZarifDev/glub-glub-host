import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import type { RuntimePaths } from '../../shared/contract'
import { parseServerLine, type ServerLogEvent } from './server-log'

export interface ServerLaunch {
  runtime: RuntimePaths
  memoryMb: number
  serverDir: string
}

type EventListener = (event: ServerLogEvent) => void

export class MinecraftServerProcess {
  readonly exited: Promise<void>
  lastErrorLine?: string
  private readonly child: ChildProcessWithoutNullStreams
  private readonly listeners = new Set<EventListener>()

  constructor(launch: ServerLaunch, onEvent: EventListener) {
    this.listeners.add(onEvent)
    this.child = spawn(
      launch.runtime.javaExecutable,
      [`-Xmx${launch.memoryMb}M`, '-jar', launch.runtime.serverJar, 'nogui'],
      { cwd: launch.serverDir, windowsHide: true }
    )
    this.exited = new Promise((resolve) => {
      this.child.once('exit', () => resolve())
      this.child.once('error', (error) => {
        this.lastErrorLine = error.message
        resolve()
      })
    })
    // A broken stdin means the server can no longer be told to save or stop.
    this.child.stdin.on('error', () => this.child.kill())
    createInterface({ input: this.child.stdout }).on('line', (line) => this.emit(parseServerLine(line)))
    createInterface({ input: this.child.stderr }).on('line', (line) => {
      this.lastErrorLine = line
    })
  }

  sendCommand(command: string): void {
    if (this.child.stdin.writable) this.child.stdin.write(`${command}\n`)
  }

  waitFor(kind: ServerLogEvent['kind'], timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const settle = (error?: Error) => {
        clearTimeout(timer)
        this.listeners.delete(listener)
        if (error) reject(error)
        else resolve()
      }
      const listener: EventListener = (event) => {
        if (event.kind === kind) settle()
      }
      const timer = setTimeout(() => settle(new Error('O servidor não respondeu a tempo')), timeoutMs)
      this.listeners.add(listener)
      void this.exited.then(() => settle(new Error('O servidor fechou')))
    })
  }

  async stop(timeoutMs: number): Promise<void> {
    this.sendCommand('stop')
    const killTimer = setTimeout(() => this.child.kill(), timeoutMs)
    await this.exited
    clearTimeout(killTimer)
  }

  private emit(event: ServerLogEvent | undefined): void {
    if (!event) return
    for (const listener of [...this.listeners]) listener(event)
  }
}
