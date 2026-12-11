import { describe, expect, it } from 'vitest'
import { resizedBounds } from './window-resize'

const START = { x: 100, y: 100, width: 900, height: 700 }
const MINIMUM = { width: 800, height: 600 }

describe('resizing a window by its edge', () => {
  it('grows from the right and bottom without moving', () => {
    expect(resizedBounds(START, 'bottom-right', 50, 40, MINIMUM)).toEqual({ x: 100, y: 100, width: 950, height: 740 })
  })

  it('grows from the left and top by moving the origin', () => {
    expect(resizedBounds(START, 'top-left', -30, -20, MINIMUM)).toEqual({ x: 70, y: 80, width: 930, height: 720 })
  })

  it('stops at the minimum size and keeps the opposite edge in place', () => {
    expect(resizedBounds(START, 'top-left', 500, 500, MINIMUM)).toEqual({ x: 200, y: 200, width: 800, height: 600 })
  })

  it('changes one side only for a straight edge', () => {
    expect(resizedBounds(START, 'right', 20, 99, MINIMUM)).toEqual({ x: 100, y: 100, width: 920, height: 700 })
  })
})
