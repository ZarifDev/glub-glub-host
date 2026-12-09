import { cp, mkdir, rename, rm } from 'node:fs/promises'
import { dirname } from 'node:path'

/** Rename cannot cross drives, so that case falls back to copy and delete. */
export async function moveFolder(source: string, target: string): Promise<void> {
  await mkdir(dirname(target), { recursive: true })
  try {
    await rename(source, target)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error
    await cp(source, target, { recursive: true, preserveTimestamps: true })
    await rm(source, { recursive: true, force: true })
  }
}
