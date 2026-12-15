import type { Difficulty, ServerOptions } from '../../../../shared/contract'
import { LIGHTWEIGHT_DISTANCES, MAX_CHUNK_DISTANCE, MIN_CHUNK_DISTANCE } from '../../../../shared/initial-states'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../../components/action-row/ActionRow'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { OnlineModeRow } from '../../components/online-mode-row/OnlineModeRow'
import { Screen } from '../../components/screen/Screen'
import { SelectRow } from '../../components/select-row/SelectRow'
import { ToggleRow } from '../../components/toggle-row/ToggleRow'
import { rangeOptions } from '../../format/range-options'
import { useAsyncAction } from '../../hooks/use-async-action'
import type { GroupInfoState } from '../../hooks/use-group-info'

const DIFFICULTY_OPTIONS: { value: Difficulty; label: string }[] = [
  { value: 'peaceful', label: 'Pacífico' },
  { value: 'easy', label: 'Fácil' },
  { value: 'normal', label: 'Normal' },
  { value: 'hard', label: 'Difícil' }
]
const DISTANCE_OPTIONS = rangeOptions(MIN_CHUNK_DISTANCE, MAX_CHUNK_DISTANCE, (chunks) => `${chunks} chunks`)

interface ServerScreenProps {
  groupInfo: GroupInfoState
  canEdit: boolean
  isSessionActive: boolean
  onBack: () => void
}

/** Saved in the group, so it holds for whoever hosts and takes effect when the server opens. */
export function ServerScreen({ groupInfo, canEdit, isSessionActive, onBack }: ServerScreenProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const options = groupInfo.info?.serverOptions
  const isDisabled = !canEdit || isSessionActive || !options || isBusy
  const usesLightweightDistances = options?.viewDistance === LIGHTWEIGHT_DISTANCES.viewDistance &&
    options.simulationDistance === LIGHTWEIGHT_DISTANCES.simulationDistance
  const change = (changed: Partial<ServerOptions>) =>
    run(async () => {
      if (!options) return
      const serverOptions = { ...options, ...changed }
      await hostApi.setServerOptions(serverOptions)
      groupInfo.update({ serverOptions })
    })

  return (
    <Screen title="Servidor" onBack={onBack}>
      <ListGroup title="Jogo" hasFields>
        <SelectRow
          label="Dificuldade"
          value={options?.difficulty}
          options={DIFFICULTY_OPTIONS}
          isDisabled={isDisabled}
          onChange={(difficulty) => void change({ difficulty: difficulty as Difficulty })}
        />
        <ToggleRow label="PvP" isOn={options?.isPvpAllowed ?? false} isDisabled={isDisabled} onChange={(isPvpAllowed) => void change({ isPvpAllowed })} />
      </ListGroup>
      <ListGroup title="Desempenho" hasFields>
        <ActionRow
          label="Perfil leve"
          detail={`Visão ${LIGHTWEIGHT_DISTANCES.viewDistance} · Simulação ${LIGHTWEIGHT_DISTANCES.simulationDistance}`}
          actionText={usesLightweightDistances ? 'Em uso' : 'Aplicar'}
          isDisabled={isDisabled || usesLightweightDistances}
          onClick={() => void change(LIGHTWEIGHT_DISTANCES)}
        />
        <SelectRow
          label="Visão"
          value={options && String(options.viewDistance)}
          options={DISTANCE_OPTIONS}
          isDisabled={isDisabled}
          onChange={(chunks) => void change({ viewDistance: Number(chunks) })}
        />
        <SelectRow
          label="Simulação"
          value={options && String(options.simulationDistance)}
          options={DISTANCE_OPTIONS}
          isDisabled={isDisabled}
          onChange={(chunks) => void change({ simulationDistance: Number(chunks) })}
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
      <ListGroup title="Conexão" hasFields>
        <ToggleRow
          label="Troca automática"
          isOn={options?.isAutoSwitchEnabled ?? false}
          isDisabled={isDisabled}
          onChange={(isAutoSwitchEnabled) => void change({ isAutoSwitchEnabled })}
        />
      </ListGroup>
      <ErrorMessage message={errorMessage} />
      <OnlineModeRow groupInfo={groupInfo} isEditable={canEdit && !isSessionActive} />
    </Screen>
  )
}
