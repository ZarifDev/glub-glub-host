/** Remembers the last values under a key that always means the same content, and lets the oldest go. */
export class RecentValues<T> {
  private readonly values = new Map<string, T>()

  constructor(private readonly limit: number) {}

  get(key: string): T | undefined {
    return this.values.get(key)
  }

  forget(key: string): void {
    this.values.delete(key)
  }

  remember(key: string, value: T): void {
    this.values.delete(key)
    this.values.set(key, value)
    if (this.values.size > this.limit) this.values.delete(this.values.keys().next().value!)
  }
}
