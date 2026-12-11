import { dirname, join } from 'node:path'
import type { ModLoader } from '../../shared/contract'
import { readJsonIfExists } from '../storage/stored-file'

// Prism and MultiMC record what an instance runs on, next to its game folder.
const INSTANCE_FILE = 'mmc-pack.json'
const COMPONENT_IDS: Record<ModLoader, string> = { forge: 'net.minecraftforge', fabric: 'net.fabricmc.fabric-loader' }

/** The loader version the modpack was made for, when its folder says so. */
export async function readPackLoaderVersion(gameDir: string, loader: ModLoader): Promise<string | undefined> {
  const instance = await readJsonIfExists<{ components?: { uid: string; version?: string }[] }>(join(dirname(gameDir), INSTANCE_FILE))
  return instance?.components?.find((component) => component.uid === COMPONENT_IDS[loader])?.version
}
