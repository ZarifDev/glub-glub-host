import { useState } from 'react'
import type { GroupInfo } from '../../../shared/contract'
import { hostApi } from '../app/glub-glub-host'
import { useLoadedValue } from './use-loaded-value'

const loadGroupInfo = () => hostApi.getGroupInfo()

export interface GroupInfoState {
  /** Undefined only until the first read. */
  info?: GroupInfo
  update: (change: Partial<GroupInfo>) => void
}

/** Read once by the main screen and handed down, so the screens it opens are born filled in. */
export function useGroupInfo(): GroupInfoState {
  const { value: loaded } = useLoadedValue(loadGroupInfo)
  // Shown from what was saved: reading it back right after the write can still answer the old value.
  const [changes, setChanges] = useState<Partial<GroupInfo>>({})
  return {
    info: loaded && { ...loaded, ...changes },
    update: (change) => setChanges((previous) => ({ ...previous, ...change }))
  }
}
