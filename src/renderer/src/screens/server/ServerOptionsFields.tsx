import type { ReactNode } from 'react'
import { canCarryAgent } from '../../../../shared/agent-support'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { OnlineModeRow } from '../../components/online-mode-row/OnlineModeRow'
import { ToggleRow } from '../../components/toggle-row/ToggleRow'
import { VersionSelect } from '../../components/version-select/VersionSelect'
import type { GroupInfoState } from '../../hooks/use-group-info'
import { DedicatedServerFields } from './DedicatedServerFields'
import { PLAYER_ROWS } from './property-rows'
import { PropertyRows } from './PropertyRows'
import { RulesGroup } from './RulesGroup'
import { useServerOptions } from './use-server-options'

interface ServerOptionsFieldsProps {
  groupInfo: GroupInfoState
  canEdit: boolean
  isSessionActive: boolean
  versions?: string[]
  isVersionEditable: boolean
  chosenMemoryMb?: number
  /** Groups that come before the rules. */
  children: ReactNode
}

/** What the group chooses for its server, whoever hosts. */
export function ServerOptionsFields({ groupInfo, canEdit, isSessionActive, versions, isVersionEditable, chosenMemoryMb, children }: ServerOptionsFieldsProps) {
  const { options, isDisabled, change, errorMessage } = useServerOptions(groupInfo, canEdit, isSessionActive)

  return (
    <>
      <ListGroup title="Jogo">
        <VersionSelect groupInfo={groupInfo} versions={versions} isEditable={isVersionEditable} />
        <OnlineModeRow groupInfo={groupInfo} isEditable={canEdit && !isSessionActive} />
        <PropertyRows rows={PLAYER_ROWS} info={groupInfo.info} isDisabled={isDisabled} change={change} />
      </ListGroup>
      {children}
      <RulesGroup title="Regras" info={groupInfo.info} isDisabled={isDisabled} change={change} />
      {(!groupInfo.info || canCarryAgent(groupInfo.info)) && (
        <ListGroup title="Desempenho">
          <ToggleRow
            label="Simulação adaptativa"
            hint="Diminui a simulação quando o servidor pesa e depois volta"
            isOn={options?.isLanSimulationAdaptive === true}
            isDisabled={isDisabled}
            onChange={(isLanSimulationAdaptive) => void change({ isLanSimulationAdaptive })}
          />
          <ToggleRow
            label="Antecipar terreno"
            hint="Prepara o terreno antes de alguém chegar nele"
            isOn={options?.isLanTerrainPrefetchEnabled === true}
            isDisabled={isDisabled}
            onChange={(isLanTerrainPrefetchEnabled) => void change({ isLanTerrainPrefetchEnabled })}
          />
        </ListGroup>
      )}
      <DedicatedServerFields groupInfo={groupInfo} isDisabled={isDisabled} isSessionActive={isSessionActive} chosenMemoryMb={chosenMemoryMb} change={change} />
      <ErrorMessage message={errorMessage} />
    </>
  )
}
