import type { LocalSettings } from '../../../../shared/contract'
import { MAX_SYNC_INTERVAL_MINUTES, MIN_SYNC_INTERVAL_MINUTES } from '../../../../shared/initial-states'
import { hostApi } from '../../app/glub-glub-host'
import { rangeOptions } from '../../format/range-options'
import { useAsyncAction } from '../../hooks/use-async-action'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { SelectRow } from '../select-row/SelectRow'

const DISABLED_VALUE = 'disabled'

const SYNC_OPTIONS = [
  { value: DISABLED_VALUE, label: 'Por evento' },
  ...rangeOptions(MIN_SYNC_INTERVAL_MINUTES, MAX_SYNC_INTERVAL_MINUTES, (minutes) => `${minutes} min (experimental)`)
]

interface SyncSelectProps {
  settings: LocalSettings
}

export function SyncSelect({ settings }: SyncSelectProps) {
  const { errorMessage, run } = useAsyncAction()
  const change = (value: string) =>
    run(async () => {
      if (value === DISABLED_VALUE) return hostApi.setAutoSync(false)
      await hostApi.setSyncInterval(Number(value))
      await hostApi.setAutoSync(true)
    })

  return (
    <div>
      <SelectRow
        label="Sincronização"
        hint="Quando o app confere se há um mundo mais novo na nuvem"
        value={settings.isAutoSyncEnabled ? String(settings.syncIntervalMinutes) : DISABLED_VALUE}
        options={SYNC_OPTIONS}
        onChange={(value) => void change(value)}
      />
      <ErrorMessage message={errorMessage} />
    </div>
  )
}
