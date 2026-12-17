import { useMemo } from 'react'
import { hostApi } from '../../app/glub-glub-host'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import { centerIconPath } from '../morph-icon/icon-path'
import { MorphIcon } from '../morph-icon/MorphIcon'
import './window-controls.css'

const WINDOW_ICON_SIZE = 10
const WINDOW_ICON_ORIGIN = 3
const WINDOW_ICON_BOUNDS = { width: WINDOW_ICON_SIZE, height: WINDOW_ICON_SIZE, x: WINDOW_ICON_ORIGIN, y: WINDOW_ICON_ORIGIN }
const ICON_SHAPES = {
  minimize: 'M3 8h10',
  maximize: 'M5 3h6a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z',
  restore: 'M5 5h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM6 3h5a2 2 0 0 1 2 2v5',
  close: 'M3 3l10 10M13 3L3 13'
}

interface WindowControlProps {
  shape: keyof typeof ICON_SHAPES
  label: string
  onClick: () => void
}

function WindowControl({ shape, label, onClick }: WindowControlProps) {
  const outline = useMemo(() => centerIconPath(ICON_SHAPES[shape], WINDOW_ICON_BOUNDS), [shape])
  return (
    <button className="window-control" type="button" aria-label={label} onMouseDown={skipMouseFocus} onClick={onClick}>
      <MorphIcon outline={outline} />
    </button>
  )
}

export function WindowControls({ isMaximized }: { isMaximized: boolean }) {
  return (
    <div className="window-controls">
      <WindowControl shape="minimize" label="Minimizar" onClick={() => void hostApi.minimizeWindow()} />
      <WindowControl
        shape={isMaximized ? 'restore' : 'maximize'}
        label={isMaximized ? 'Restaurar' : 'Maximizar'}
        onClick={() => void hostApi.toggleMaximizeWindow()}
      />
      <WindowControl shape="close" label="Fechar" onClick={() => void hostApi.closeWindow()} />
    </div>
  )
}
