import type { ModLoader } from './contract'

export const LOADER_NAMES: Record<ModLoader, string> = { forge: 'Forge', neoforge: 'NeoForge', fabric: 'Fabric', quilt: 'Quilt' }
export const MOD_LOADERS = Object.keys(LOADER_NAMES) as ModLoader[]

export const isModLoader = (name: string): name is ModLoader => Object.hasOwn(LOADER_NAMES, name)
