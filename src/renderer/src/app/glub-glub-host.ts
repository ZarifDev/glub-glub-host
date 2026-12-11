import type { GlubGlubHostApi } from '../../../shared/contract'

declare global {
  interface Window {
    glubGlubHost: GlubGlubHostApi
  }
}

export const hostApi = window.glubGlubHost

export { describeError } from '../../../shared/describe-error'
