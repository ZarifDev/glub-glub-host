import { describe, expect, it, vi } from 'vitest'
import { StallMarkers } from './stall-markers'

describe('stall markers', () => {
  it('rejects stale clicks and stops reading after a host change', () => {
    let current = true
    const capture = new StallMarkers(() => current)
    const samplePressure = vi.fn(() => ({
      direct: 1, tunnels: 2, directBytes: 1024, tunnelBytes: 64, waitingBytes: 128, oldestMs: 250, blockedPaths: 1
    }))
    const bridge = { samplePressure, port: 0, close: vi.fn() }
    expect(() => capture.mark('previous')).toThrow()
    expect(capture.mark(capture.id)).toBe(1)
    capture.sample(bridge)
    current = false
    capture.sample(bridge)
    current = true
    capture.sample(bridge)
    expect(() => capture.mark(capture.id)).toThrow()
    expect(samplePressure).toHaveBeenCalledTimes(1)
    expect(bridge.close).not.toHaveBeenCalled()
    expect(capture.report()).toContain('Travada marcada 1')
    expect(capture.report()).toContain('1 | 2 | 1024 | 64 | 128 | 250 | 1')
  })

  it('uses observed ticks, without expanding missing entries or computing percentiles from averages', () => {
    const capture = new StallMarkers(() => true)
    capture.ticks(Array.from({ length: 100 }, (_, index) => (index + 1) * 1_000_000), 3)
    capture.ticks([0, -1], 0)
    expect(capture.report()).toContain('LAN 100 | ignorados 5 | acima de 50 ms 50 | p95 (ms) 95.00 | p99 (ms) 99.00 | máximo (ms) 100.00')
  })

  it('reports missing observations instead of reporting a healthy path', () => {
    const capture = new StallMarkers(() => true)
    capture.sample()
    expect(capture.report()).toContain('Sem amostras da ponte')
  })
})
