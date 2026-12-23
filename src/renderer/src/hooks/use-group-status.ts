import { useCallback, useSyncExternalStore } from 'react'
import type { WorldRepo } from '../../../shared/contract'
import { repoKey } from '../../../shared/world-repo'

/** Listens from the first use on, so a screen opened again is born in the current state. */
export function createGroupStatusStore<Status extends { repo?: WorldRepo }>(
  listen: (listener: (status: Status) => void) => () => void
) {
  const states = new Map<string, Status>()
  const listenersByGroup = new Map<string, Set<() => void>>()
  let isListening = false

  const startListening = () => {
    if (isListening) return
    isListening = true
    listen((status) => {
      if (!status.repo) return
      const updatedKey = repoKey(status.repo)
      states.set(updatedKey, status)
      listenersByGroup.get(updatedKey)?.forEach((changed) => changed())
    })
  }
  const get = (key: string): Status | undefined => {
    startListening()
    return states.get(key)
  }
  const subscribe = (key: string, listener: () => void) => {
    startListening()
    const listeners = listenersByGroup.get(key) ?? new Set<() => void>()
    listeners.add(listener)
    listenersByGroup.set(key, listeners)
    return () => {
      listeners.delete(listener)
      if (!listeners.size) listenersByGroup.delete(key)
    }
  }
  return { subscribe, get }
}

export function useGroupStatus<Status extends { repo?: WorldRepo }>(
  repo: WorldRepo, store: ReturnType<typeof createGroupStatusStore<Status>>, initialStatus: Status
): Status {
  const key = repoKey(repo)
  const subscribe = useCallback((listener: () => void) => store.subscribe(key, listener), [store, key])
  return useSyncExternalStore(subscribe, () => store.get(key) ?? initialStatus)
}
