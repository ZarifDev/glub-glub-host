import type { StorageKind } from '../../../../shared/contract'
import { isDriveOffered } from '../../../../shared/google-oauth-app'
import type { SelectOption } from '../select-row/SelectRow'

export const STORAGE_LABELS: Record<StorageKind, string> = { github: 'GitHub', 'google-drive': 'Google Drive' }

export const DRIVE_SOON_LABEL = `${STORAGE_LABELS['google-drive']} (em breve)`

export const STORAGE_OPTIONS: SelectOption[] = [
  { value: 'github', label: STORAGE_LABELS.github },
  { value: 'google-drive', label: isDriveOffered ? STORAGE_LABELS['google-drive'] : DRIVE_SOON_LABEL, isDisabled: !isDriveOffered }
]
