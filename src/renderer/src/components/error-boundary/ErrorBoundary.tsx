import { Component, type ReactNode } from 'react'
import { Button } from '../button/Button'
import { StepScreen } from '../step-screen/StepScreen'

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
        <div className="app-content">
          <StepScreen title="Algo falhou" actions={<Button label="Recarregar" onClick={() => location.reload()} />} />
        </div>
      </div>
    )
  }
}
