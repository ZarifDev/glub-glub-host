import { cp, link } from 'node:fs/promises'

const LINK_UNSUPPORTED_CODES = new Set(['EPERM', 'EXDEV', 'ENOTSUP', 'EMLINK'])

/** One file under two names, so the second takes no space. A disk that cannot link gets a copy. */
export async function linkOrCopy(source: string, target: string): Promise<void> {
  try {
    await link(source, target)
  } catch (error) {
    if (!LINK_UNSUPPORTED_CODES.has((error as NodeJS.ErrnoException).code ?? '')) throw error
    await cp(source, target)
  }
}
