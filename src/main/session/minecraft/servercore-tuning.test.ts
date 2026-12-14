import { describe, expect, it } from 'vitest'
import { withoutDynamicDistances } from './servercore-tuning'

const TUNED_BY_OLD_APP = `features:
  disable-spawn-chunks: false
dynamic:
  # Enables dynamic performance checks.
  enabled: true
  target-mspt: 35
activation-range:
  enabled: true
`

describe('withoutDynamicDistances', () => {
  it('turns only the automatic control off, and leaves the rest of the pack alone', () => {
    const untuned = withoutDynamicDistances(TUNED_BY_OLD_APP)
    expect(untuned).toContain('checks.\n  enabled: false')
    expect(untuned).toContain('activation-range:\n  enabled: true')
    expect(withoutDynamicDistances(untuned)).toBe(untuned)
    expect(withoutDynamicDistances(TUNED_BY_OLD_APP.replaceAll('\n', '\r\n'))).toContain('checks.\r\n  enabled: false')
  })
})
