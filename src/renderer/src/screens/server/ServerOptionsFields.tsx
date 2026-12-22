import type { Difficulty } from '../../../../shared/contract'
import { MAX_CHUNK_DISTANCE, MIN_CHUNK_DISTANCE } from '../../../../shared/initial-states'
import { faCaretDown } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import type { ReactNode } from 'react'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { OnlineModeRow } from '../../components/online-mode-row/OnlineModeRow'
import { SelectRow } from '../../components/select-row/SelectRow'
import { ToggleRow } from '../../components/toggle-row/ToggleRow'
import { rangeOptions } from '../../format/range-options'
import type { GroupInfoState } from '../../hooks/use-group-info'
import { VersionSelect } from '../../components/version-select/VersionSelect'
import { useServerOptions } from './use-server-options'

const DIFFICULTY_OPTIONS: { value: Difficulty; label: string }[] = [
  { value: 'peaceful', label: 'Pacífico' },
  { value: 'easy', label: 'Fácil' },
  { value: 'normal', label: 'Normal' },
  { value: 'hard', label: 'Difícil' }
]
const DISTANCE_OPTIONS = rangeOptions(MIN_CHUNK_DISTANCE, MAX_CHUNK_DISTANCE, (chunks) => `${chunks} chunks`)

interface ServerOptionsFieldsProps {
  groupInfo: GroupInfoState
  canEdit: boolean
  isSessionActive: boolean
  versions?: string[]
  isVersionEditable: boolean
  /** Groups that come before the advanced one. */
  children: ReactNode
}

/** What the game is like and what it costs the host. */
export function ServerOptionsFields({ groupInfo, canEdit, isSessionActive, versions, isVersionEditable, children }: ServerOptionsFieldsProps) {
  const { options, isDisabled, change, errorMessage } = useServerOptions(groupInfo, canEdit, isSessionActive)

  return (
    <>
      <ListGroup title="Jogo" hasFields>
        <VersionSelect groupInfo={groupInfo} versions={versions} isEditable={isVersionEditable} />
        <OnlineModeRow groupInfo={groupInfo} isEditable={canEdit && !isSessionActive} />
        <SelectRow
          label="Dificuldade"
          value={options?.difficulty}
          options={DIFFICULTY_OPTIONS}
          isDisabled={isDisabled}
          onChange={(difficulty) => void change({ difficulty: difficulty as Difficulty })}
        />
        <ToggleRow label="PvP" isOn={options?.isPvpAllowed ?? false} isDisabled={isDisabled} onChange={(isPvpAllowed) => void change({ isPvpAllowed })} />
      </ListGroup>
      {children}
      <details className="server-advanced">
        <summary className="list-group-title">
          Desempenho
          <FontAwesomeIcon icon={faCaretDown} aria-hidden="true" />
        </summary>
        <ListGroup hasFields>
          <SelectRow
            label="Visão"
            value={options && String(options.viewDistance)}
            options={DISTANCE_OPTIONS}
            isDisabled={isDisabled}
            onChange={(chunks) => void change({ viewDistance: Number(chunks), areDistancesChosen: true })}
          />
          <SelectRow
            label="Simulação"
            value={options && String(options.simulationDistance)}
            options={DISTANCE_OPTIONS}
            isDisabled={isDisabled}
            onChange={(chunks) => void change({ simulationDistance: Number(chunks), areDistancesChosen: true })}
          />
          <ToggleRow
            label="Simulação adaptativa na LAN"
            isOn={options?.isLanSimulationAdaptive === true && options.simulationDistance > MIN_CHUNK_DISTANCE}
            isDisabled={isDisabled || options?.simulationDistance === MIN_CHUNK_DISTANCE}
            onChange={(isLanSimulationAdaptive) => void change({ isLanSimulationAdaptive })}
          />
          <ToggleRow
            label="Antecipar terreno na LAN"
            isOn={options?.isLanTerrainPrefetchEnabled === true}
            isDisabled={isDisabled}
            onChange={(isLanTerrainPrefetchEnabled) => void change({ isLanTerrainPrefetchEnabled })}
          />
        </ListGroup>
      </details>
      <ErrorMessage message={errorMessage} />
    </>
  )
}
