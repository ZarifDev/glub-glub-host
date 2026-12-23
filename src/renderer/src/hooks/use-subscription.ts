import { useSyncExternalStore } from 'react'

type Listen<Value> = (listener: (value: Value) => void) => () => void

/** Heard for as long as the app runs, so a screen is born with the last value instead of showing the initial one for a frame. */
export function createLatestState<Value>(listen: Listen<Value>) {
  const listeners = new Set<() => void>()
  let received: { value: Value } | undefined
  listen((value) => {
    received = { value }
    listeners.forEach((changed) => changed())
  })
  return {
    read: (initialValue: Value): Value => (received ? received.value : initialValue),
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    }
  }
}

const states = new WeakMap<object, unknown>()

function stateOf<Value>(listen: Listen<Value>): ReturnType<typeof createLatestState<Value>> {
  const state = states.get(listen) ?? createLatestState(listen)
  states.set(listen, state)
  return state as ReturnType<typeof createLatestState<Value>>
}

export function useSubscription<Value>(listen: Listen<Value>, initialValue: Value): Value {
  const state = stateOf(listen)
  return useSyncExternalStore(state.subscribe, () => state.read(initialValue))
}
