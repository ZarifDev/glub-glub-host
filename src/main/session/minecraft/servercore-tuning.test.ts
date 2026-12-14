import { describe, expect, it } from 'vitest'
import { withDynamicDistances } from './servercore-tuning'

const CONFIG = `features:
  enabled: false
dynamic:
  # Enables dynamic performance checks.
  enabled: false
  dynamic-settings:
    - setting: 'SIMULATION_DISTANCE'
      max: 10
      min: 2
    - setting: 'VIEW_DISTANCE'
      max: 10
      min: 2
`

describe('withDynamicDistances', () => {
  it('turns the control on under the chosen ceilings, and nothing else', () => {
    const tuned = withDynamicDistances(CONFIG, { viewDistance: 12, simulationDistance: 6 })
    expect(tuned).toContain('features:\n  enabled: false')
    expect(tuned).toContain('checks.\n  enabled: true')
    expect(tuned).toContain("'SIMULATION_DISTANCE'\n      max: 6\n      min: 4")
    expect(tuned).toContain("'VIEW_DISTANCE'\n      max: 12\n      min: 4")
    expect(withDynamicDistances(tuned, { viewDistance: 12, simulationDistance: 6 })).toBe(tuned)
  })
})
