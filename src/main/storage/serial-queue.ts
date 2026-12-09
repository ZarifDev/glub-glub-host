/** Runs tasks one at a time in call order; each caller still gets its own result or error. */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve()

  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task)
    // The chain only orders tasks; the failure itself reaches the caller through `result`.
    this.tail = result.then(
      () => undefined,
      () => undefined
    )
    return result
  }
}
