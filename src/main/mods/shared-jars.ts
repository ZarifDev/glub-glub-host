import { link, rename, rm, lstat } from 'node:fs/promises'
import { join } from 'node:path'
import type { ModFile } from '../../shared/contract'
import { hashFile } from '../setup/download-file'
import { MODS_FOLDER } from './pack-folders'

// Launchers load only names ending in .jar, so one left by a power cut is ignored and cleared next time.
const LINK_SUFFIX = '.glub-link'

const statIfThere = (path: string) => lstat(path, { bigint: true }).catch(() => undefined)

/**
 * The app's own game folders hold the same jars, and one already on this disk takes no second space: the same
 * file under two names. Only identical ones; a disk without links, a jar a game holds open or anything that
 * changes meanwhile keeps its own copy. Every writer of these folders replaces a jar by rename, never in place,
 * so the other names keep their content.
 */
export async function shareJarStorage(files: ModFile[], gameDirs: string[], isBusy = async () => false): Promise<void> {
  const safe: string[] = []
  for (const dir of gameDirs) {
    if ((await statIfThere(dir))?.isDirectory() && (await statIfThere(join(dir, MODS_FOLDER)))?.isDirectory()) safe.push(dir)
  }
  const [first, ...others] = safe
  if (!first) return
  for (const { name, sha1 } of files) {
    if (!name.toLowerCase().endsWith('.jar') || /[\\/:]/.test(name)) continue
    if (await isBusy()) return
    const source = join(first, MODS_FOLDER, name)
    const held = await statIfThere(source)
    if (!held?.isFile()) continue
    for (const gameDir of others) {
      const target = join(gameDir, MODS_FOLDER, name)
      const found = await statIfThere(target)
      if (!found?.isFile() || found.dev !== held.dev || found.ino === held.ino || found.size !== held.size) continue
      // Not the copies' `.partial`: this runs in the background, next to an install that may be writing one.
      const partial = target + LINK_SUFFIX
      try {
        if ((await hashFile(target, 'sha1')) !== sha1) continue
        // A leftover may itself be a second name of a jar; removing a name never touches the content.
        await rm(partial, { force: true })
        await link(source, partial)
        // The linked file is checked, not the name: the jar could have been replaced since.
        const linked = await hashFile(partial, 'sha1')
        if (await isBusy()) {
          await rm(partial, { force: true })
          return
        }
        const current = await statIfThere(target)
        if (linked !== sha1 || current?.ino !== found.ino || current.ctimeNs !== found.ctimeNs || current.mtimeNs !== found.mtimeNs) {
          await rm(partial, { force: true })
          continue
        }
        await rename(partial, target)
      } catch (error) {
        // A game holding the jar open, or a disk without links: the copy stays.
        console.warn('Mod não compartilhado', target, error)
        await rm(partial, { force: true }).catch(() => undefined)
      }
    }
  }
}
