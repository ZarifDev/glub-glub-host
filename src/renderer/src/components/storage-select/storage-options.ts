import type { StorageKind } from '../../../../shared/contract'

export const STORAGE_LABELS: Record<StorageKind, string> = { github: 'GitHub', 'google-drive': 'Google Drive' }

export const STORAGE_OPTIONS = (Object.keys(STORAGE_LABELS) as StorageKind[]).map((value) => ({ value, label: STORAGE_LABELS[value] }))
