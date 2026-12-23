import { useState } from 'react'
import type { ServerOptions } from '../../../../shared/contract'
import { MAX_CHUNK_DISTANCE, MIN_CHUNK_DISTANCE } from '../../../../shared/initial-states'
import { ListGroup } from '../../components/list-group/ListGroup'
import { SectionToggle } from '../../components/section-toggle/SectionToggle'
import { SelectRow } from '../../components/select-row/SelectRow'
import { rangeOptions } from '../../format/range-options'
import type { GroupInfoState } from '../../hooks/use-group-info'
import { DISTANCE_ROWS, SYSTEM_ROWS, type PropertyRow } from './property-rows'
import { PropertyRows } from './PropertyRows'
import { ServerMemoryRow } from './ServerMemoryRow'

const DISTANCE_OPTIONS = rangeOptions(MIN_CHUNK_DISTANCE, MAX_CHUNK_DISTANCE, (chunks) => `${chunks} chunks`)

interface DedicatedServerFieldsProps {
  groupInfo: GroupInfoState
  isDisabled: boolean
  isSessionActive: boolean
  chosenMemoryMb?: number
  change: (changed: Partial<ServerOptions>) => Promise<unknown>
}

/** What only a dedicated server has. In LAN the host's own game decides. */
export function DedicatedServerFields({ groupInfo: { info }, isDisabled, isSessionActive, chosenMemoryMb, change }: DedicatedServerFieldsProps) {
  const [isOpen, setIsOpen] = useState(false)
  const options = info?.serverOptions
  const rows = (properties: PropertyRow[]) => <PropertyRows rows={properties} info={info} isDisabled={isDisabled} change={change} />

  return (
    <>
      <SectionToggle title="Avançado (servidor dedicado)" isOpen={isOpen} onToggle={() => setIsOpen(!isOpen)} />
      {isOpen && (
        <>
          <ListGroup title="Distâncias">
            <SelectRow
              label="Visão"
              hint="Até onde o servidor envia o mapa"
              value={options && String(options.viewDistance)}
              options={DISTANCE_OPTIONS}
              isDisabled={isDisabled}
              onChange={(chunks) => void change({ viewDistance: Number(chunks), areDistancesChosen: true })}
            />
            <SelectRow
              label="Simulação"
              hint="Até onde mobs, plantas e máquinas funcionam"
              value={options && String(options.simulationDistance)}
              options={DISTANCE_OPTIONS}
              isDisabled={isDisabled}
              onChange={(chunks) => void change({ simulationDistance: Number(chunks), areDistancesChosen: true })}
            />
            {rows(DISTANCE_ROWS)}
          </ListGroup>
          <ListGroup title="Sistema">
            <ServerMemoryRow chosenMb={chosenMemoryMb} isDisabled={isSessionActive} />
            {rows(SYSTEM_ROWS)}
          </ListGroup>
        </>
      )}
    </>
  )
}
