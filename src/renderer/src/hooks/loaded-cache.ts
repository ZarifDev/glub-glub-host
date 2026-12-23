import { OptimisticValue } from './optimistic-value'

/** The last answer of each key, for as long as the app runs, so a screen opens filled in while it is read again. */
const values = new Map<string, OptimisticValue<unknown>>()
const listeners = new Set<() => void>()

function entryOf<Value>(key: string): OptimisticValue<Value> {
  const entry = values.get(key) ?? new OptimisticValue<unknown>(() => listeners.forEach((listener) => listener()))
  values.set(key, entry)
  return entry as OptimisticValue<Value>
}

export const readCached = <Value>(key: string | undefined): Value | undefined =>
  key === undefined ? undefined : (values.get(key)?.read() as Value | undefined)

export const writeCached = (key: string, value: unknown): void => entryOf(key).confirm(value)

export function updateCached<Value>(key: string, change: (value: Value) => Value): void {
  const confirmed = entryOf<Value>(key).readConfirmed()
  if (confirmed !== undefined) writeCached(key, change(confirmed))
}

/** Shown at once and saved behind. */
export const saveCached = <Value>(key: string, change: (value: Value) => Value, send: () => Promise<void>): Promise<void> =>
  entryOf<Value>(key).save(change, send)

export function subscribeCache(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Reads ahead of the screen that will show it, once per key. */
export function prefetch(key: string, load: () => Promise<unknown>): void {
  if (readCached(key) !== undefined) return
  load().then(
    (value) => writeCached(key, value),
    (error) => console.warn('Leitura antecipada falhou', key, error)
  )
}
