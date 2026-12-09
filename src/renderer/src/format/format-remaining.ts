const SECONDS_PER_MINUTE = 60
const SECONDS_PER_HOUR = 3600

/** Rounded up, so it never says "0" while something is still left. */
export function formatRemaining(seconds: number): string {
  if (seconds < SECONDS_PER_MINUTE) return `falta ${Math.max(Math.ceil(seconds), 1)} s`
  if (seconds < SECONDS_PER_HOUR) return `faltam ${Math.ceil(seconds / SECONDS_PER_MINUTE)} min`
  return `faltam ${Math.ceil(seconds / SECONDS_PER_HOUR)} h`
}
