import { Component, type ReactNode } from 'react'
import { Titlebar } from '../../app/Titlebar'
import { Button } from '../button/Button'
import { StepScreen } from '../step-screen/StepScreen'
import { WindowControls } from '../window-frame/WindowControls'

/** The window is see-through, so a screen that fails to draw would look like the app never opened. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { hasFailed: boolean }> {
  state = { hasFailed: false }

  static getDerivedStateFromError() {
    return { hasFailed: true }
  }

  componentDidCatch(error: unknown) {
    console.error('Tela não desenhada', error)
  }

  render() {
    if (!this.state.hasFailed) return this.props.children
    return (
      <div className="app">
        {/* The window has no frame of its own: without these, a screen that fails cannot be moved or closed. */}
        <Titlebar />
        <WindowControls isMaximized={false} />
        <div className="app-content">
          <StepScreen title="Algo falhou" actions={<Button label="Recarregar" onClick={() => location.reload()} />} />
        </div>
      </div>
    )
  }
}
