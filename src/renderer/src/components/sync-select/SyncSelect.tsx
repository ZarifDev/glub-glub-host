import type { LocalSettings, SyncStatus } from '../../../../shared/contract'
import { MAX_SYNC_INTERVAL_MINUTES, MIN_SYNC_INTERVAL_MINUTES } from '../../../../shared/initial-states'
import { hostApi } from '../../app/glub-glub-host'
import { rangeOptions } from '../../format/range-options'
import { useAsyncAction } from '../../hooks/use-async-action'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { SelectRow } from '../select-row/SelectRow'
import { describeSync } from '../server-status/describe-sync'
import './sync-select.css'

const DISABLED_VALUE = 'disabled'

const SYNC_OPTIONS = [
  { value: DISABLED_VALUE, label: 'Desativada' },
  ...rangeOptions(MIN_SYNC_INTERVAL_MINUTES, MAX_SYNC_INTERVAL_MINUTES, (minutes) => `A cada ${minutes} min`)
]

interface SyncSelectProps {
  settings: LocalSettings
  status: SyncStatus
}

export function SyncSelect({ settings, status }: SyncSelectProps) {
  const { errorMessage, run } = useAsyncAction()
  const view = status.phase === 'disabled' ? undefined : describeSync(status)
  const change = (value: string) =>
    run(async () => {
      if (value === DISABLED_VALUE) return hostApi.setAutoSync(false)
      await hostApi.setSyncInterval(Number(value))
      await hostApi.setAutoSync(true)
    })

  return (
    <div className="sync-select">
      <SelectRow
        label={view?.label ?? 'Sincronização'}
        value={settings.isAutoSyncEnabled ? String(settings.syncIntervalMinutes) : DISABLED_VALUE}
        options={SYNC_OPTIONS}
        onChange={(value) => void change(value)}
      />
      <ErrorMessage message={errorMessage} />
    </div>
  )
}
