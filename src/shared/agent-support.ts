import type { GroupInfo } from './contract'

// The only game the agent knows the insides of.
const AGENT_MINECRAFT_VERSION = '1.20.1'
const AGENT_LOADER = 'forge'

/** LAN and the options that work inside the game need it. */
export const canCarryAgent = ({ minecraftVersion, loader }: Pick<GroupInfo, 'minecraftVersion' | 'loader'>): boolean =>
  minecraftVersion === AGENT_MINECRAFT_VERSION && loader === AGENT_LOADER
