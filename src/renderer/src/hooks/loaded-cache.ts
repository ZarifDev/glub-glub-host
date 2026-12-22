/** The last answer of each key, for as long as the app runs, so a screen opens filled in while it is read again. */
const values = new Map<string, unknown>()
const listeners = new Set<() => void>()

export const readCached = <Value>(key: string | undefined): Value | undefined =>
  key === undefined ? undefined : (values.get(key) as Value | undefined)

export function writeCached(key: string, value: unknown): void {
  values.set(key, value)
  for (const listener of listeners) listener()
}

export function updateCached<Value>(key: string, change: (value: Value) => Value): void {
  if (values.has(key)) writeCached(key, change(values.get(key) as Value))
}

export function subscribeCache(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Reads ahead of the screen that will show it, once per key. */
export function prefetch(key: string, load: () => Promise<unknown>): void {
  if (values.has(key)) return
  load().then(
    (value) => writeCached(key, value),
    (error) => console.warn('Leitura antecipada falhou', key, error)
  )
}
