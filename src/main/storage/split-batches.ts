export interface BatchLimits {
  maxBytes: number
  maxItems?: number
}

/** In order, a new batch whenever the next item would pass a limit. One too big for any goes alone. */
export function splitIntoBatches<T extends { size: number }>(items: T[], { maxBytes, maxItems = Infinity }: BatchLimits): T[][] {
  const batches: T[][] = []
  let bytes = 0
  for (const item of items) {
    const current = batches.at(-1)
    if (!current || current.length >= maxItems || bytes + item.size > maxBytes) {
      batches.push([item])
      bytes = 0
    } else current.push(item)
    bytes += item.size
  }
  return batches
}
