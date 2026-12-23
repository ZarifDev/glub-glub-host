type Change<Value> = (value: Value) => Value

/** What was read, with the changes still on their way shown on top, so nobody waits for the storage. */
export class OptimisticValue<Value> {
  private confirmed?: Value
  private shown?: Value
  private readonly unsaved = new Set<Change<Value>>()

  constructor(private readonly onChange: () => void) {}

  read = (): Value | undefined => this.shown

  readConfirmed = (): Value | undefined => this.confirmed

  confirm(value: Value): void {
    this.confirmed = value
    this.show()
  }

  /** A save that fails takes its change off the screen. */
  async save(change: Change<Value>, send: () => Promise<void>): Promise<void> {
    const ownChange: Change<Value> = (value) => change(value)
    this.unsaved.add(ownChange)
    this.show()
    try {
      await send()
      if (this.confirmed !== undefined) this.confirmed = ownChange(this.confirmed)
    } finally {
      this.unsaved.delete(ownChange)
      this.show()
    }
  }

  private show(): void {
    this.shown = this.confirmed === undefined ? undefined : [...this.unsaved].reduce<Value>((value, change) => change(value), this.confirmed)
    this.onChange()
  }
}
