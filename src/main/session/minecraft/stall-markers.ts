import { randomUUID } from 'node:crypto'
import type { PreviousWrites } from '../../bridge/multipath-link'
import type { Bridge } from '../../bridge/bridge'

const MAX_MARKS = 120
const MAX_TICKS = 4096
const NANOS_PER_MS = 1_000_000
const TICK_BUDGET_MS = 50
const millis = (nanos: number) => (nanos / NANOS_PER_MS).toFixed(2)
const CLOSED = 'A gravação terminou'

export class StallMarkers {
  readonly id = randomUUID()
  private readonly lines: string[] = []
  private readonly previous: PreviousWrites = new WeakMap()
  private hasBridgeSample = false
  private readonly durations: number[] = []
  private skipped = 0
  private marks = 0
  private hasEnded = false

  constructor(private readonly isCurrent: () => boolean) {}

  mark(id: string): number {
    if (id !== this.id || this.hasEnded || !this.isCurrent()) throw new Error(CLOSED)
    if (this.marks >= MAX_MARKS) throw new Error('Limite de marcações atingido')
    this.lines.push(new Date().toISOString() + ' | Travada marcada ' + ++this.marks)
    return this.marks
  }

  ticks(nanos: number[], skipped: number): void {
    if (this.hasEnded) return
    this.skipped += skipped
    let peak = 0
    for (const duration of nanos) {
      if (!Number.isSafeInteger(duration) || duration <= 0 || this.durations.length >= MAX_TICKS) {
        this.skipped++
        continue
      }
      this.durations.push(duration)
      peak = Math.max(peak, duration)
    }
    if (peak > 0) this.lines.push(new Date().toISOString() + ' | Pico do lote LAN recebido (ms) ' + millis(peak))
  }

  private tickSummary(): string {
    const sorted = this.durations.sort((a, b) => a - b)
    if (!sorted.length) return 'Sem ticks individuais. O JFR pode fornecer médias.'
    const percentile = (fraction: number) => millis(sorted[Math.ceil(sorted.length * fraction) - 1])
    const slow = sorted.filter((duration) => duration > TICK_BUDGET_MS * NANOS_PER_MS).length
    return [
      'Ticks observados na LAN ' + sorted.length, 'ignorados ' + this.skipped,
      'acima de 50 ms ' + slow, 'p95 (ms) ' + percentile(0.95), 'p99 (ms) ' + percentile(0.99), 'máximo (ms) ' + percentile(1)
    ].join(' | ')
  }

  sample(bridge?: Bridge): void {
    if (this.hasEnded) return
    const time = new Date().toISOString()
    try {
      if (!this.isCurrent()) {
        this.lines.push(time + ' | Hospedagem encerrada ou alterada')
        this.hasEnded = true
        return
      }
      const sample = bridge?.samplePressure?.(this.previous)
      if (!sample) return
      this.hasBridgeSample = true
      this.lines.push([
        time, sample.direct, sample.tunnels, sample.directBytes, sample.tunnelBytes, sample.waitingBytes, sample.oldestMs, sample.blockedPaths
      ].join(' | '))
    } catch (error) {
      this.hasEnded = true
      console.warn('Leitura da ponte interrompida', error)
      this.lines.push(time + ' | Leitura da ponte interrompida')
    }
  }

  report(): string {
    return [
      '',
      this.tickSummary(),
      'Marcações e ponte local. Horário do clique em UTC, sujeito ao tempo de reação.',
      'UTC | caminhos diretos | túneis | bytes diretos | bytes pelo túnel | bytes sem confirmação | espera mais antiga (ms) | caminhos com escrita bloqueada',
      'Amostras pontuais. Caminhos conectados podem estar ociosos. Espera por confirmação inclui fila e não mede ping.',
      this.hasBridgeSample
        ? 'Bytes escritos desde a amostra anterior, incluindo controle. A primeira leitura de cada caminho é a referência.'
        : 'Sem amostras da ponte. Conexões fora dela não são medidas.',
      ...this.lines,
      ''
    ].join('\n')
  }
}
