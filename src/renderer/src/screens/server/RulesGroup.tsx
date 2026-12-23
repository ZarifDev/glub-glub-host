import { ListGroup } from '../../components/list-group/ListGroup'
import { ToggleRow } from '../../components/toggle-row/ToggleRow'
import { RULE_ROWS } from './property-rows'
import { PropertyRows, type PropertyChanges } from './PropertyRows'

interface RulesGroupProps extends PropertyChanges {
  /** Left out where the section opens and closes by its own title. */
  title?: string
}

/** The same group on the Servidor and Mundo screens. */
export function RulesGroup({ title, info, isDisabled, change }: RulesGroupProps) {
  return (
    <ListGroup title={title}>
      <ToggleRow label="PvP" hint="Jogadores podem se atacar" isOn={info?.serverOptions.isPvpAllowed ?? false} isDisabled={isDisabled} onChange={(isPvpAllowed) => void change({ isPvpAllowed })} />
      <PropertyRows rows={RULE_ROWS} info={info} isDisabled={isDisabled} change={change} />
    </ListGroup>
  )
}
