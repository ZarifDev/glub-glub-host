import { ListGroup } from '../../components/list-group/ListGroup'
import { SERVER_GLOW_STATE_KEYS, SERVER_GLOW_STATES, resolveServerGlow, type ServerGlowSelection, type ServerGlowState } from '../../components/server-status/server-glow-states'
import { ToggleRow } from '../../components/toggle-row/ToggleRow'

interface GlowStateSelectionProps {
  enabledStates: ServerGlowSelection
  onChange: (state: ServerGlowState, enabled: boolean) => void
}

export function GlowStateSelection({ enabledStates, onChange }: GlowStateSelectionProps) {
  return (
    <details className="server-options">
      <summary>Gradiente por estado</summary>
      <div className="server-options-content">
        <ListGroup>
          {SERVER_GLOW_STATE_KEYS.map((state) => (
            <ToggleRow key={state} label={SERVER_GLOW_STATES[state].label}
              isOn={Boolean(resolveServerGlow(state, enabledStates))} onChange={(enabled) => onChange(state, enabled)} />
          ))}
        </ListGroup>
      </div>
    </details>
  )
}
