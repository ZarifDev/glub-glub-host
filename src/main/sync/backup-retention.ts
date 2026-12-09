/** Backup names are timestamps, so name order is age order and everything past the newest `limit` goes. */
export const backupsToPrune = (names: string[], limit: number): string[] => [...names].sort().reverse().slice(limit)
