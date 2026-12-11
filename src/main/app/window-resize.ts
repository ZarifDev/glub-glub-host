import type { Rectangle, Size } from 'electron'
import type { WindowResizeEdge } from '../../shared/contract'

export function resizedBounds(start: Rectangle, edge: WindowResizeEdge, deltaX: number, deltaY: number, minimum: Size): Rectangle {
  let { x, y, width, height } = start
  if (edge.includes('right')) width = Math.max(minimum.width, start.width + deltaX)
  if (edge.includes('bottom')) height = Math.max(minimum.height, start.height + deltaY)
  if (edge.includes('left')) {
    width = Math.max(minimum.width, start.width - deltaX)
    x = start.x + start.width - width
  }
  if (edge.includes('top')) {
    height = Math.max(minimum.height, start.height - deltaY)
    y = start.y + start.height - height
  }
  return { x, y, width, height }
}
