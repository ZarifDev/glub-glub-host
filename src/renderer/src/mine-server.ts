export const mineServer = window.mineServer

export function openExternalLink(url: string): void {
  window.open(url, '_blank')
}

export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
