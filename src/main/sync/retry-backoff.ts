const FIRST_RETRY_DELAY_MS = 15_000
const MAX_RETRY_DELAY_MS = 5 * 60_000

/** Doubles from the first delay and stays at the ceiling, so a retry never stops but never floods GitHub. */
export const retryDelay = (attempt: number): number => Math.min(FIRST_RETRY_DELAY_MS * 2 ** (attempt - 1), MAX_RETRY_DELAY_MS)
