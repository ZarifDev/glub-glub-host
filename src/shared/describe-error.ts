import type { RecoveryAction } from './contract'

// Errors thrown in ipcMain.handle reach the renderer as "Error invoking remote method '<channel>': Error: <message>".
const IPC_ERROR_PREFIX = /^Error invoking remote method '[^']*': (?:\w*Error: )?/

export class RecoverableError extends Error {
  constructor(
    message: string,
    readonly recovery: RecoveryAction,
    options?: ErrorOptions
  ) {
    super(message, options)
  }
}

export function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(IPC_ERROR_PREFIX, '')
}

export const recoveryOf = (error: unknown): RecoveryAction =>
  error instanceof RecoverableError ? error.recovery : 'retry'
