import { execFile } from 'node:child_process'
import { appendFile, lstat, mkdir, mkdtemp, rename, rmdir } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import type { Bridge } from '../../bridge/bridge'
import type { HostedServer } from './hosted-server'
import { StallMarkers } from './stall-markers'
import { isMissingFileError, PARTIAL_FILE_SUFFIX } from '../../storage/stored-file'

const run = promisify(execFile)
const COMMAND_TIMEOUT_MS = 20_000
const DURATION_SECONDS = 60
const SECOND_MS = 1_000
const FLUSH_ATTEMPTS = 10
const MAX_SIZE = '64m'
const REPORT_LIMITS = ['-Xmx128m', '-XX:ActiveProcessorCount=2']
const REPORT_TIMEOUT_MS = 60_000
const NO_RECORDINGS = /^No available recordings\.?\s*$/m
const ACTIVE_RECORDING = /^Recording \d+:/m
const STARTED = /^Started recording \d+/m
const UNAVAILABLE = 'JFR indisponível neste Java. Veja os registros.'
const NOT_HOSTING = 'A hospedagem local não está ativa'
const RECORDING = 'Já existe uma gravação JFR'
const options = { windowsHide: true, timeout: COMMAND_TIMEOUT_MS }

// jcmd joins its arguments before the target VM parses them again.
const quoted = (path: string) => '"' + path.replaceAll('\\', '/') + '"'

interface DiagnosticSources {
  bridge?: Promise<Bridge | undefined>
  server?: HostedServer
}

export interface DiagnosticTools {
  bin: string
  reader: string
  logs: string
  publishRecording(id: string | undefined): void
}

async function waitForRecording(path: string): Promise<void> {
  let previousSize = 0
  for (let attempt = 0; attempt < FLUSH_ATTEMPTS; attempt++) {
    await delay(SECOND_MS)
    try {
      const file = await lstat(path)
      if (!file.isFile()) throw new Error('Arquivo JFR inválido')
      if (file.size > 0 && file.size === previousSize) return
      previousSize = file.size
    } catch (error) {
      if (!isMissingFileError(error)) throw error
      previousSize = 0
    }
  }
  throw new Error('Gravação indisponível. A sessão pode ter terminado antes da coleta.')
}

export class ChunkDiagnostics {
  private isRunning = false
  private markers?: StallMarkers

  constructor(private readonly tools: DiagnosticTools) {}

  markStall(id: string): number {
    if (!this.markers) throw new Error('Não há gravação ativa')
    return this.markers.mark(id)
  }

  async record(currentPid: () => number | undefined, sources: DiagnosticSources = {}): Promise<string> {
    if (this.isRunning) throw new Error(RECORDING)
    const pid = currentPid()
    // jcmd interprets zero as every process.
    if (!pid || !Number.isSafeInteger(pid) || pid < 1) throw new Error(NOT_HOSTING)
    this.isRunning = true
    try {
      return await this.capture(pid, currentPid, sources)
    } finally {
      this.isRunning = false
    }
  }

  private async observe(isCurrent: () => boolean, sources: DiagnosticSources): Promise<string> {
    const markers = new StallMarkers(isCurrent)
    this.markers = markers
    let bridge: Bridge | undefined
    void sources.bridge?.then((ready) => {
      bridge = ready
      if (this.markers === markers) markers.sample(bridge)
    }).catch((error) => console.warn('Ponte indisponível', error))
    const timer = setInterval(() => markers.sample(bridge), SECOND_MS)
    let unsubscribe: (() => void) | undefined
    try {
      if (isCurrent()) unsubscribe = sources.server?.observeTicks?.(DURATION_SECONDS, (ticks, skipped) => markers.ticks(ticks, skipped))
      this.tools.publishRecording(markers.id)
      await delay(DURATION_SECONDS * SECOND_MS)
      markers.sample(bridge)
      return markers.report()
    } finally {
      clearInterval(timer)
      unsubscribe?.()
      this.markers = undefined
      this.tools.publishRecording(undefined)
    }
  }

  private async capture(pid: number, currentPid: () => number | undefined, sources: DiagnosticSources): Promise<string> {
    const { bin, reader, logs } = this.tools
    const command = async (...args: string[]) => {
      if (currentPid() !== pid) throw new Error(NOT_HOSTING)
      try {
        const { stdout } = await run(join(bin, 'jcmd.exe'), [String(pid), ...args], options)
        return stdout
      } catch (error) {
        console.warn('JFR indisponível', error)
        throw new Error(UNAVAILABLE)
      }
    }
    const check = await command('JFR.check')
    if (ACTIVE_RECORDING.test(check)) throw new Error(RECORDING)
    if (!NO_RECORDINGS.test(check)) {
      console.warn('JFR não confirmado')
      throw new Error(UNAVAILABLE)
    }
    await mkdir(logs, { recursive: true })
    const dir = await mkdtemp(join(logs, 'JFR-'))
    const recording = join(dir, 'chunks.jfr')
    try {
      const response = await command(
        'JFR.start', 'name=GlubChunks', 'duration=' + DURATION_SECONDS + 's', 'maxsize=' + MAX_SIZE,
        'dumponexit=false', 'settings=' + quoted(join(reader, 'chunks.jfc')), 'filename=' + quoted(recording)
      )
      if (!STARTED.test(response)) {
        console.warn('JFR recusado', response)
        throw new Error(UNAVAILABLE)
      }
    } catch (error) {
      await rmdir(dir).catch((failure) => console.warn('Pasta de diagnóstico mantida', failure))
      throw error
    }
    console.log('JFR iniciado', basename(dir))
    const timeline = await this.observe(() => currentPid() === pid, sources)
    await waitForRecording(recording)
    const report = join(dir, 'resumo.txt')
    const partial = report + PARTIAL_FILE_SUFFIX
    try {
      await run(join(bin, 'java.exe'), [...REPORT_LIMITS, '-cp', reader, 'ChunkReport', recording, partial, String(DURATION_SECONDS)], {
        windowsHide: true, timeout: REPORT_TIMEOUT_MS
      })
      await appendFile(partial, timeline)
      await rename(partial, report)
    } catch (error) {
      console.warn('Resumo JFR indisponível', error)
      throw new Error('Gravação salva sem resumo em ' + basename(dir))
    }
    console.log('JFR concluído', basename(dir))
    return basename(dir)
  }
}
