import { MAX_BACKUP_LIMIT, MIN_BACKUP_LIMIT } from '../../../../shared/initial-states'
import { hostApi } from '../../app/glub-glub-host'
import { rangeOptions } from '../../format/range-options'
import { useAsyncAction } from '../../hooks/use-async-action'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { SelectRow } from '../select-row/SelectRow'

const OPTIONS = rangeOptions(MIN_BACKUP_LIMIT, MAX_BACKUP_LIMIT)

export function BackupLimitSelect({ limit }: { limit: number }) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  return (
    <div>
      <SelectRow
        label="Quantos guardar"
        hint="Ao passar disso, o mais antigo é apagado"
        value={String(limit)}
        options={OPTIONS}
        isDisabled={isBusy}
        onChange={(value) => void run(() => hostApi.setBackupLimit(Number(value)))}
      />
      <ErrorMessage message={errorMessage} />
    </div>
  )
}
