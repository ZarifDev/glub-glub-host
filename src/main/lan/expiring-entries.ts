interface TimedEntry<T> {
  value: T
  seenAt: number
}

/** Keyed values that vanish once `lifetimeMs` passes without another `set` for the same key. */
export class ExpiringEntries<T> {
  private readonly entries = new Map<string, TimedEntry<T>>()

  constructor(
    private readonly lifetimeMs: number,
    private readonly now: () => number = Date.now
  ) {}

  set(key: string, value: T): void {
    this.entries.set(key, { value, seenAt: this.now() })
  }

  get(key: string): T | undefined {
    this.prune()
    return this.entries.get(key)?.value
  }

  delete(key: string): void {
    this.entries.delete(key)
  }

  clear(): void {
    this.entries.clear()
  }

  values(): T[] {
    this.prune()
    return [...this.entries.values()].map((entry) => entry.value)
  }

  private prune(): void {
    const oldestAllowed = this.now() - this.lifetimeMs
    for (const [key, entry] of this.entries) {
      if (entry.seenAt < oldestAllowed) this.entries.delete(key)
    }
  }
}
