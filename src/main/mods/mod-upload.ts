import { randomUUID } from 'node:crypto'

export class ModUpload {
  private readonly controller = new AbortController()
  private id?: string
  readonly signal = this.controller.signal

  constructor(private readonly publish: (id: string | undefined) => void) {}

  prepare(): void {
    this.signal.throwIfAborted()
    if (this.id) return
    this.id = randomUUID()
    this.publish(this.id)
  }

  cancel(id: string): void {
    if (!this.id || id !== this.id) return
    this.close()
    this.controller.abort()
  }

  // Once the settings write begins, its outcome must reach the caller.
  commit(): void {
    this.signal.throwIfAborted()
    this.close()
  }

  close(): void {
    if (!this.id) return
    this.id = undefined
    this.publish(undefined)
  }
}
