/** When a member may use the game's commands: always, only while hosting, or never. */
const COMMAND_ACCESSES = ['always', 'hosting', 'never'] as const
export type CommandAccess = (typeof COMMAND_ACCESSES)[number]

/** By login, in lower case. */
export type CommandAccesses = Record<string, CommandAccess>

export const isCommandAccess = (value: unknown): value is CommandAccess => COMMAND_ACCESSES.includes(value as CommandAccess)

/** Undefined for who was never chosen: only the host is then given commands, and nobody has them taken. */
export function chosenCommandAccess(accesses: CommandAccesses | undefined, login: string): CommandAccess | undefined {
  const access = accesses?.[login.toLowerCase()]
  return isCommandAccess(access) ? access : undefined
}

export const mayUseCommands = (access: CommandAccess | undefined, isHost: boolean): boolean => access === 'always' || (isHost && access !== 'never')
