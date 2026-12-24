const MS_PER_SECOND = 1_000
const SECONDS_PER_MINUTE = 60
const SECONDS_PER_HOUR = 3600

const padded = (value: number): string => String(value).padStart(2, '0')

/** As a stopwatch, such as 4:07 or 1:04:07. Never negative, as the clocks of two PCs may differ. */
export function formatElapsed(milliseconds: number): string {
  const seconds = Math.max(Math.floor(milliseconds / MS_PER_SECOND), 0)
  const hours = Math.floor(seconds / SECONDS_PER_HOUR)
  const minutes = Math.floor((seconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE)
  const rest = padded(seconds % SECONDS_PER_MINUTE)
  return hours > 0 ? `${hours}:${padded(minutes)}:${rest}` : `${minutes}:${rest}`
}
