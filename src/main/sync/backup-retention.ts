/** UTC to the second, so name order is age order, and safe in folder and branch names. */
export const backupName = (now: Date): string => now.toISOString().slice(0, 19).replaceAll(':', '-')

/** Everything past the newest `limit` goes; older branches named by local minute still sort by date first. */
export const backupsToPrune = (names: string[], limit: number): string[] => [...names].sort().reverse().slice(limit)
