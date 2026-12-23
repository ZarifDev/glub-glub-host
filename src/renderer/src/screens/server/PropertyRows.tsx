import type { GroupInfo, ServerOptions } from '../../../../shared/contract'
import { resolveDedicatedProperties, type DedicatedProperty } from '../../../../shared/server-properties'
import { SelectRow, type SelectOption } from '../../components/select-row/SelectRow'
import { ToggleRow } from '../../components/toggle-row/ToggleRow'
import type { PropertyRow } from './property-rows'

const DEDICATED_NOTE = <span className="row-note">(Servidor dedicado)</span>

/** A value from the host's own file may be none of the usual ones. */
const withCurrent = (options: SelectOption[], value: string | undefined): SelectOption[] =>
  value === undefined || options.some((option) => option.value === value) ? options : [{ value, label: value }, ...options]

export interface PropertyChanges {
  info?: GroupInfo
  isDisabled: boolean
  change: (changed: Partial<ServerOptions>) => Promise<unknown>
}

interface PropertyRowsProps extends PropertyChanges {
  rows: PropertyRow[]
}

export function PropertyRows({ rows, info, isDisabled, change }: PropertyRowsProps) {
  const chosenProperties = info?.serverOptions.chosenProperties
  // What the server opens with, counting a change still being saved.
  const inUse = info && resolveDedicatedProperties(chosenProperties, (name) => info.dedicatedProperties[name])
  const choose = (name: DedicatedProperty, value: string) => void change({ chosenProperties: { ...chosenProperties, [name]: value } })

  return rows.map(({ name, label, hint, isDedicatedOnly, options }) => {
    const note = isDedicatedOnly && DEDICATED_NOTE
    return options ? (
      <SelectRow key={name} label={label} hint={hint} note={note} value={inUse?.[name]} options={withCurrent(options, inUse?.[name])} isDisabled={isDisabled} onChange={(value) => choose(name, value)} />
    ) : (
      <ToggleRow key={name} label={label} hint={hint} note={note} isOn={inUse?.[name] === 'true'} isDisabled={isDisabled} onChange={(isOn) => choose(name, String(isOn))} />
    )
  })
}
