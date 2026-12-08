/// <reference types="vite/client" />
import type { MineServerApi } from '../../shared/contract'

declare global {
  interface Window {
    mineServer: MineServerApi
  }
}
