import { hostApi } from '../../app/glub-glub-host'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { SelectRow } from '../../components/select-row/SelectRow'
import { rangeOptions } from '../../format/range-options'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useLoadedValue } from '../../hooks/use-loaded-value'

const MB_PER_GB = 1024
const AUTOMATIC = 'automatic'

const loadServerMemory = () => hostApi.getServerMemory()

const formatGb = (memoryMb: number): string => `${(memoryMb / MB_PER_GB).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} GB`

interface ServerMemoryRowProps {
  chosenMb?: number
  isDisabled: boolean
}

/** Kept on this PC: each host has their own memory. */
export function ServerMemoryRow({ chosenMb, isDisabled }: ServerMemoryRowProps) {
  const { value: memory, errorMessage: loadError } = useLoadedValue(loadServerMemory)
  const { errorMessage, run } = useAsyncAction()
  const options = memory
    ? [{ value: AUTOMATIC, label: `Automática, ${formatGb(memory.automatic)}` }, ...rangeOptions(1, Math.floor(memory.total / MB_PER_GB), (gigabytes) => `${gigabytes} GB`)]
    : []
  const value = chosenMb === undefined ? AUTOMATIC : String(chosenMb / MB_PER_GB)
  return (
    <>
      <SelectRow
        label="Memória neste PC"
        hint="Memória do servidor dedicado. Cada PC tem a sua"
        value={memory && value}
        options={options}
        isDisabled={isDisabled}
        onChange={(chosen) => void run(() => hostApi.setServerMemory(chosen === AUTOMATIC ? undefined : Number(chosen) * MB_PER_GB))}
      />
      <ErrorMessage message={errorMessage ?? loadError} />
    </>
  )
}
