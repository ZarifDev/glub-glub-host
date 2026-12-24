import type { ModLoader } from '../../shared/contract'

/** What Prism and MultiMC call each loader. */
export const LOADER_COMPONENTS: Record<ModLoader, string> = {
  forge: 'net.minecraftforge',
  neoforge: 'net.neoforged',
  fabric: 'net.fabricmc.fabric-loader',
  quilt: 'org.quiltmc.quilt-loader'
}
