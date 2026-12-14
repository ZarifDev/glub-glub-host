type Listener<Value> = (value: Value) => void

/**
 * A state is sent only when it changes, so a screen opened later is handed the last one. Listens from the start,
 * before any screen exists.
 */
export function keepLatest<Value>(listen: (receive: Listener<Value>) => void): (listener: Listener<Value>) => () => void {
  const listeners = new Set<Listener<Value>>()
  let latest: { value: Value } | undefined
  listen((value) => {
    latest = { value }
    for (const listener of listeners) listener(value)
  })
  return (listener) => {
    listeners.add(listener)
    if (latest) listener(latest.value)
    return () => void listeners.delete(listener)
  }
}
