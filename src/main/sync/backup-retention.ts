/** UTC to the second, so name order is age order, and safe in folder and branch names. */
export const backupName = (now: Date): string => now.toISOString().slice(0, 19).replaceAll(':', '-')

const BACKUP_NAME_PATTERN = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})$/

/** Undefined for names from older versions, which used another format. */
export function backupDate(name: string): Date | undefined {
  const match = BACKUP_NAME_PATTERN.exec(name)
  return match ? new Date(`${match[1]}T${match[2]}:${match[3]}:${match[4]}Z`) : undefined
}

/** Everything past the newest `limit` goes; older branches named by local minute still sort by date first. */
export const backupsToPrune = (names: string[], limit: number): string[] => [...names].sort().reverse().slice(limit)
