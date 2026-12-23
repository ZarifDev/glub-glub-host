import { useSyncExternalStore } from 'react'

// Kept outside the rows: the screen may be left while a removal is still on its way.
const removing = new Set<string>()
const listeners = new Set<() => void>()

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function setRemoving(key: string, isRemoving: boolean): void {
  if (isRemoving) removing.add(key)
  else removing.delete(key)
  for (const listener of listeners) listener()
}

export const useIsRemoving = (key: string): boolean => useSyncExternalStore(subscribe, () => removing.has(key), () => false)
