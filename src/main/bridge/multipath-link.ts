import type { Duplex } from 'node:stream'

const DATA_FRAME = 0
const RECEIVED_FRAME = 1
const END_FRAME = 2
const POSITION_BYTES = 6
const LENGTH_AT = 1 + POSITION_BYTES
const HEADER_BYTES = LENGTH_AT + 4
// Past this much unconfirmed the local side waits, as it would on a direct connection to a slow peer.
const MAX_UNCONFIRMED_BYTES = 4 * 1024 * 1024
const INITIAL_UPLOAD_WINDOW = 192 * 1024
const MIN_UPLOAD_WINDOW = 128 * 1024
const FAST_DELIVERY_MS = 125
const SLOW_DELIVERY_MS = 180
const HEARTBEAT_MS = 1_000
// A receipt sent at once goes out just ahead of the reply, and a relay then holds the reply behind it.
const RECEIPT_DELAY_MS = 200
const BULK_BYTES = 8 * 1024
// Sent twice, a crowded fight may not fit in the upload. A larger copy delays the receipts and then calls for more copies.
const RACED_BYTES_PER_BEAT = 16 * 1024
const MIN_PEER_WINDOW = 2 * BULK_BYTES
const LOCAL_READ_BYTES = 64 * 1024
const INITIAL_RECEIPT_WAIT_MS = 260
const MAX_RECEIPT_WAIT_MS = 400
const RECEIPT_MARGIN_MS = 120
const WAIT_DECAY = 0.95
const RETRY_DIRECT_MS = 1_000
// A network can stop carrying a connection without ever closing it.
const SILENT_PATH_MS = 3_500
// No side sends more than one read of a socket at once; a longer frame is not from the bridge.
const MAX_FRAME_BYTES = 1024 * 1024
// Twice what the game itself waits: after that nobody is coming back for this connection.
const ABANDONED_AFTER_MS = 60_000

function frame(type: number, position: number, payload: Buffer = Buffer.alloc(0)): Buffer {
  const packet = Buffer.allocUnsafe(HEADER_BYTES + payload.length)
  packet.writeUInt8(type)
  packet.writeUIntBE(position, 1, POSITION_BYTES)
  packet.writeUInt32BE(payload.length, LENGTH_AT)
  payload.copy(packet, HEADER_BYTES)
  return packet
}

/** Told to a path that comes asking for a connection already over. */
export const CLOSED_NOTICE = frame(END_FRAME, 0)

interface Chunk {
  position: number
  end: number
  packet: Buffer
  queuedAt: number
}

interface PathCounter {
  readonly bytesWritten: number
}

export type PreviousWrites = WeakMap<PathCounter, number>

export interface BridgePressure {
  directBytes: number
  tunnelBytes: number
  direct: number
  tunnels: number
  waitingBytes: number
  oldestMs: number
  blockedPaths: number
}

interface PathState {
  counter?: PathCounter
  isTunnel: boolean
  /** Where this path writes from; unknown until the peer says where it is. */
  next?: number
  heardAt: number
  isToldEnd: boolean
}

/**
 * Light traffic races on both paths. Bulk or sustained traffic gets a head start on the direct path.
 * Only the peer's cumulative receipt can retire bytes from the replay queue.
 */
export class MultipathLink {
  private readonly paths = new Map<Duplex, PathState>()
  private readonly unconfirmed: Chunk[] = []
  private uploadWindow = INITIAL_UPLOAD_WINDOW
  private sampledThrough = 0
  private sent = 0
  private lastBulkEnd = 0
  private confirmed = 0
  private received = 0
  private isEnding = false
  private isClosed = false
  private abandonment?: NodeJS.Timeout
  private receipt?: NodeJS.Timeout
  private lastReceipt = 0
  private fallback?: NodeJS.Timeout
  private raceUntil = 0
  private racedBytes = 0
  private receiptWait = INITIAL_RECEIPT_WAIT_MS
  private progressedAt = 0
  private bulkProgressAt = 0
  private beatAt = Date.now()
  private readonly heartbeat: NodeJS.Timeout

  constructor(
    private readonly local: Duplex,
    private readonly onClose: () => void,
    private readonly uploadPeers?: () => number
  ) {
    local.on('readable', () => this.readLocal())
    local.on('error', () => local.destroy())
    local.on('close', () => this.end())
    this.heartbeat = setInterval(() => this.beat(), HEARTBEAT_MS).unref()
  }

  /** `buffered` is what arrived on the path before it was handed over. */
  attach(path: Duplex, buffered: Buffer = Buffer.alloc(0), isTunnel = false, counter?: PathCounter): void {
    if (this.isClosed) return void path.destroy()
    const state: PathState = { heardAt: Date.now(), isToldEnd: false, isTunnel, counter }
    let pending: Buffer = Buffer.alloc(0)
    const read = (bytes: Buffer): void => {
      state.heardAt = Date.now()
      pending = pending.length ? Buffer.concat([pending, bytes]) : bytes
      while (pending.length >= HEADER_BYTES) {
        const length = pending.readUInt32BE(LENGTH_AT)
        if (length > MAX_FRAME_BYTES) return void path.destroy()
        if (pending.length < HEADER_BYTES + length) return
        const position = pending.readUIntBE(1, POSITION_BYTES)
        this.accept(path, pending.readUInt8(), position, pending.subarray(HEADER_BYTES, HEADER_BYTES + length))
        pending = pending.subarray(HEADER_BYTES + length)
      }
    }
    clearTimeout(this.abandonment)
    this.paths.set(path, state)
    path.on('data', read)
    path.on('drain', () => this.pump(path, state))
    path.on('error', () => path.destroy())
    path.on('close', () => {
      this.paths.delete(path)
      if (!this.isClosed) this.pumpAll()
      if (this.paths.size === 0 && !this.isClosed) this.abandonment = setTimeout(() => this.close(), ABANDONED_AFTER_MS).unref()
    })
    path.write(frame(RECEIVED_FRAME, this.received))
    read(buffered)
  }

  close(): void {
    if (this.isClosed) return
    this.local.destroy()
    this.leave()
  }

  samplePressure(sample: BridgePressure, now: number, previous: PreviousWrites): void {
    sample.waitingBytes += this.sent - this.confirmed
    const oldest = this.unconfirmed[0]
    if (oldest) sample.oldestMs = Math.max(sample.oldestMs, now - oldest.queuedAt)
    for (const [path, state] of this.paths) {
      if (path.destroyed || state.next === undefined) continue
      if (state.isTunnel) sample.tunnels++
      else sample.direct++
      if (path.writableNeedDrain) sample.blockedPaths++
      if (state.counter) {
        const written = state.counter.bytesWritten
        const delta = written - (previous.get(state.counter) ?? written)
        previous.set(state.counter, written)
        if (state.isTunnel) sample.tunnelBytes += delta
        else sample.directBytes += delta
      }
    }
  }

  private readLocal(): void {
    if (this.isClosed || this.isEnding) return
    const limit = this.windowLimit()
    while (this.local.readableLength) {
      const room = limit - (this.sent - this.confirmed)
      if (room <= 0) break
      const bytes: Buffer | null = this.local.read(Math.min(room, this.local.readableLength, LOCAL_READ_BYTES))
      if (!bytes) break
      const packet = frame(DATA_FRAME, this.sent, bytes)
      this.unconfirmed.push({ position: this.sent, end: this.sent + bytes.length, packet, queuedAt: Date.now() })
      this.sent += bytes.length
      if (bytes.length >= BULK_BYTES) this.lastBulkEnd = this.sent
      this.pumpAll()
    }
    if (this.sent - this.confirmed >= limit && this.sampledThrough <= this.confirmed) this.sampledThrough = this.sent
    if (!this.local.readableLength) this.local.read(0)
  }

  private pumpAll(): void {
    for (const [path, state] of this.paths) this.pump(path, state)
  }

  private lastDirectActivity(): number {
    let lastDirectActivity = 0
    for (const [stream, state] of this.paths) {
      if (!state.isTunnel && !stream.destroyed && state.next !== undefined) lastDirectActivity = Math.max(lastDirectActivity, state.heardAt)
    }
    return lastDirectActivity
  }

  private waitForDirect(): boolean {
    if (this.isEnding || Date.now() < this.raceUntil) return false
    const canRace = this.racedBytes < RACED_BYTES_PER_BEAT
    // Several movement updates awaiting one receipt are still latency-sensitive.
    if (canRace && this.confirmed >= this.lastBulkEnd) return false
    const lastDirectActivity = this.lastDirectActivity()
    if (!lastDirectActivity) return false
    const started = this.unconfirmed[0].queuedAt
    // A burst can take longer than one round trip on a shared upload. Bound the extension even if receipts trickle in.
    const deadline = Math.max(started + this.receiptWait, this.progressedAt + RECEIPT_MARGIN_MS)
    // A long transfer keeps its lead only while whole blocks are arriving.
    const receiptDueAt = Math.max(Math.min(deadline, started + MAX_RECEIPT_WAIT_MS), this.bulkProgressAt + RECEIPT_MARGIN_MS)
    // A direct path that still answers is slow, not lost: more copies would only fill the upload they share.
    const waitUntil = canRace ? receiptDueAt : Math.max(receiptDueAt, lastDirectActivity + this.receiptWait)
    const remaining = waitUntil - Date.now()
    if (remaining <= 0) {
      if (lastDirectActivity < started) this.raceUntil = Date.now() + RETRY_DIRECT_MS
      return false
    }
    this.fallback ??= setTimeout(() => {
      this.fallback = undefined
      this.pumpAll()
    }, remaining).unref()
    return true
  }

  private pump(path: Duplex, state: PathState): void {
    if (this.isClosed || path.destroyed || state.next === undefined) return
    if (state.isTunnel && state.next < this.sent && this.waitForDirect()) return
    while (!path.writableNeedDrain) {
      const chunk = this.chunkAt(Math.max(state.next, this.confirmed))
      if (!chunk) break
      path.write(chunk.packet)
      if (state.isTunnel) this.racedBytes += chunk.packet.length
      state.next = chunk.end
    }
    if (this.isEnding && !state.isToldEnd && Math.max(state.next, this.confirmed) >= this.sent) {
      state.isToldEnd = true
      path.write(frame(END_FRAME, this.sent))
    }
  }

  private chunkAt(position: number): Chunk | undefined {
    if (position >= this.sent) return undefined
    let low = 0
    let high = this.unconfirmed.length - 1
    while (low < high) {
      const middle = (low + high + 1) >> 1
      if (this.unconfirmed[middle].position <= position) low = middle
      else high = middle - 1
    }
    return this.unconfirmed[low]
  }

  private beat(): void {
    // After this app itself stalled or the PC slept, what the paths brought is still unread: not their silence.
    const isLate = Date.now() - this.beatAt > 2 * HEARTBEAT_MS
    this.beatAt = Date.now()
    this.racedBytes = 0
    for (const [path, state] of this.paths) {
      if (isLate) state.heardAt = this.beatAt
      if (this.beatAt - state.heardAt > SILENT_PATH_MS) path.destroy()
      else path.write(frame(RECEIVED_FRAME, this.received))
    }
  }

  /** The local side is done: the peer closes after it has everything sent before this. */
  private end(): void {
    if (this.isClosed || this.isEnding) return
    this.isEnding = true
    if (![...this.paths.values()].some((state) => state.next !== undefined)) return this.close()
    this.pumpAll()
  }

  private accept(path: Duplex, type: number, position: number, payload: Buffer): void {
    if (this.isClosed) return
    if (type === RECEIVED_FRAME) return this.confirm(path, position)
    if (type === END_FRAME) {
      if (position <= this.received) this.finish()
      return
    }
    // Another path brought it first.
    if (position > this.received || position + payload.length <= this.received) return
    const fresh = position === this.received ? payload : payload.subarray(this.received - position)
    if (this.paths.get(path)?.isTunnel) this.observeTunnelDelivery()
    this.received = position + payload.length
    this.local.write(fresh)
    if (this.received - this.lastReceipt >= BULK_BYTES) this.sendReceipt()
    else this.receipt ??= setTimeout(() => this.sendReceipt(), RECEIPT_DELAY_MS)
  }

  // A peer already fell back during direct silence. Its reply need not wait for the same loss again.
  private observeTunnelDelivery(): void {
    const lastDirect = this.lastDirectActivity()
    const now = Date.now()
    if (lastDirect && now - lastDirect >= this.receiptWait) this.raceUntil = now + RETRY_DIRECT_MS
  }

  private sendReceipt(): void {
    clearTimeout(this.receipt)
    this.receipt = undefined
    this.lastReceipt = this.received
    const receipt = frame(RECEIVED_FRAME, this.received)
    for (const path of this.paths.keys()) path.write(receipt)
  }

  private windowLimit(): number {
    const peers = this.uploadPeers?.() ?? 1
    return peers > 1 ? Math.max(MIN_PEER_WINDOW, Math.floor(this.uploadWindow / peers)) : MAX_UNCONFIRMED_BYTES
  }

  // Leave room on the host's shared uplink. Count a full window once, even if both paths acknowledge it.
  private adjustUploadWindow(position: number): void {
    if (this.sampledThrough <= this.confirmed || position < this.sampledThrough || this.windowLimit() === MAX_UNCONFIRMED_BYTES) return
    const elapsed = this.progressedAt - this.unconfirmed[0].queuedAt
    this.sampledThrough = this.sent
    if (elapsed < FAST_DELIVERY_MS) this.uploadWindow = Math.min(MAX_UNCONFIRMED_BYTES, this.uploadWindow * 2)
    if (elapsed > SLOW_DELIVERY_MS) this.uploadWindow = Math.max(MIN_UPLOAD_WINDOW, this.uploadWindow / 2)
  }

  private confirm(path: Duplex, position: number): void {
    // The peer holds what was never sent here: it belongs to a host that opened again, and cannot resume.
    if (position > this.sent) return this.close()
    const state = this.paths.get(path)
    if (!state) return
    if (position > this.confirmed) this.recordProgress(position, state)
    state.next ??= position
    this.pump(path, state)
    if (this.local.readableLength) this.readLocal()
  }

  private recordProgress(position: number, state: PathState): void {
    this.progressedAt = Date.now()
    const deliveredBulk = position - this.confirmed >= BULK_BYTES
    if (deliveredBulk) this.bulkProgressAt = this.progressedAt
    this.adjustUploadWindow(position)
    if (deliveredBulk && position === this.sent && this.progressedAt >= this.raceUntil && !state.isTunnel) {
      const elapsed = this.progressedAt - this.unconfirmed[0].queuedAt
      this.receiptWait = Math.min(MAX_RECEIPT_WAIT_MS, Math.max(elapsed + RECEIPT_MARGIN_MS, this.receiptWait * WAIT_DECAY))
    }
    this.confirmed = position
    while (this.unconfirmed.length && this.unconfirmed[0].end <= position) this.unconfirmed.shift()
    if (position === this.sent) {
      clearTimeout(this.fallback)
      this.fallback = undefined
    }
  }

  private finish(): void {
    // Ended, not destroyed, so what was just written still reaches the game.
    this.local.end()
    this.leave()
  }

  /** The peer is told on every path, so it neither waits nor dials again. */
  private leave(): void {
    this.isClosed = true
    clearTimeout(this.abandonment)
    clearInterval(this.heartbeat)
    clearTimeout(this.fallback)
    clearTimeout(this.receipt)
    for (const [path, state] of this.paths) {
      if (!state.isToldEnd) path.write(frame(END_FRAME, this.sent))
      path.end()
    }
    this.onClose()
  }
}
