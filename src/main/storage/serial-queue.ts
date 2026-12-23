/** Runs tasks one at a time in call order; each caller still gets its own result or error. */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve()
  private pending = 0

  get isBusy(): boolean {
    return this.pending > 0
  }

  run<T>(task: () => Promise<T>): Promise<T> {
    this.pending++
    const result = this.tail.then(task).finally(() => this.pending--)
    // The chain only orders tasks; the failure itself reaches the caller through `result`.
    this.tail = result.then(
      () => undefined,
      () => undefined
    )
    return result
  }

  /** Nothing is left, not even what was asked for during the wait. */
  async whenIdle(): Promise<void> {
    while (this.isBusy) await this.tail
  }
}
