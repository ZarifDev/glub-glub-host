import type { GlubGlubHostApi } from '../../../shared/contract'

declare global {
  interface Window {
    glubGlubHost: GlubGlubHostApi
  }
}

export const hostApi = window.glubGlubHost

export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
