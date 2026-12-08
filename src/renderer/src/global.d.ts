/// <reference types="vite/client" />
import type { MineServerAppApi } from '../../shared/app-api'

declare global {
  interface Window {
    mineServer: MineServerAppApi
  }
}
