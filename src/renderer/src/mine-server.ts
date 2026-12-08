export const mineServer = window.mineServer

export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
