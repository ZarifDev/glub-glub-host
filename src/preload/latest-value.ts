type Listener<Value> = (value: Value) => void

/**
 * A state is sent only when it changes, so a screen opened later is handed the last one. Listens from the start,
 * before any screen exists.
 */
export function keepLatest<Value>(listen: (receive: Listener<Value>) => void, keyOf?: (value: Value) => string): (listener: Listener<Value>) => () => void {
  const listeners = new Set<Listener<Value>>()
  const latest = new Map<string, Value>()
  listen((value) => {
    latest.set(keyOf?.(value) ?? '', value)
    for (const listener of listeners) listener(value)
  })
  return (listener) => {
    listeners.add(listener)
    for (const value of latest.values()) listener(value)
    return () => void listeners.delete(listener)
  }
}
