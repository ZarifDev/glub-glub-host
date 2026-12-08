import type { MineServerApi } from './contract'

export interface MineServerAppApi extends MineServerApi {
  getLatestMinecraftVersion(): Promise<string>
}
