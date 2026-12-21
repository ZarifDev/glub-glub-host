/** Stops waiting for a step that cannot be interrupted. It ends on its own, so only for one that is harmless then. */
export function untilAborted<Result>(signal: AbortSignal, step: Promise<Result>): Promise<Result> {
  return new Promise((resolve, reject) => {
    const giveUp = (): void => reject(signal.reason)
    if (signal.aborted) giveUp()
    signal.addEventListener('abort', giveUp, { once: true })
    step.then(resolve, reject).finally(() => signal.removeEventListener('abort', giveUp))
  })
}
