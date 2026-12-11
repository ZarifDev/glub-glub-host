import { hostApi } from '../../app/glub-glub-host'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import './window-controls.css'

const ICON_SHAPES = {
  minimize: <path d="M3 8h10" />,
  maximize: <rect x="3" y="3" width="10" height="10" rx="2" />,
  restore: (
    <>
      <rect x="3" y="5" width="8" height="8" rx="2" />
      <path d="M6 3h5a2 2 0 0 1 2 2v5" />
    </>
  ),
  close: <path d="M3 3l10 10M13 3L3 13" />
}

interface WindowControlProps {
  shape: keyof typeof ICON_SHAPES
  label: string
  onClick: () => void
}

function WindowControl({ shape, label, onClick }: WindowControlProps) {
  return (
    <button className="window-control" type="button" aria-label={label} onMouseDown={skipMouseFocus} onClick={onClick}>
      <svg viewBox="3 3 10 10" aria-hidden="true">
        {ICON_SHAPES[shape]}
      </svg>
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
