const TRANSFER_CONCURRENCY = 6

/** Every worker stops at the first failure instead of finishing its queue. */
export async function runConcurrently<T>(items: T[], task: (item: T, signal: AbortSignal) => Promise<void>, signal: AbortSignal, concurrency = TRANSFER_CONCURRENCY): Promise<void> {
  signal.throwIfAborted()
  const stopAll = new AbortController()
  const forwardAbort = (): void => stopAll.abort(signal.reason)
  signal.addEventListener('abort', forwardAbort, { once: true })
  let nextIndex = 0
  let firstError: unknown
  const worker = async (): Promise<void> => {
    while (nextIndex < items.length && !stopAll.signal.aborted) await task(items[nextIndex++], stopAll.signal)
  }
  const failFast = (error: unknown): void => {
    firstError ??= error
    stopAll.abort(error)
  }
  try {
    await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker().catch(failFast)))
  } finally {
    signal.removeEventListener('abort', forwardAbort)
  }
  if (firstError !== undefined) throw firstError
  signal.throwIfAborted()
}
