import type { WindowResizeEdge } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import './window-resize-handles.css'

const RESIZE_EDGES: WindowResizeEdge[] = ['top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right']

export function WindowResizeHandles() {
  return (
    <>
      {RESIZE_EDGES.map((edge) => (
        <div
          key={edge}
          className="window-resize-handle"
          data-edge={edge}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            void hostApi.startWindowResize(edge)
          }}
          onLostPointerCapture={() => void hostApi.stopWindowResize()}
        />
      ))}
    </>
  )
}
