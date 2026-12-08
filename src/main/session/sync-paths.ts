const IGNORED_ROOT_ENTRIES = new Set(['server.jar', 'eula.txt', 'logs', 'libraries', 'versions', 'cache', 'crash-reports'])
const IGNORED_FILE_NAMES = new Set(['session.lock'])

export const PARTIAL_DOWNLOAD_SUFFIX = '.download'

export function isIgnoredPath(repoPath: string): boolean {
  const segments = repoPath.split('/')
  const fileName = segments[segments.length - 1]
  return (
    IGNORED_ROOT_ENTRIES.has(segments[0]) ||
    IGNORED_FILE_NAMES.has(fileName) ||
    fileName.endsWith(PARTIAL_DOWNLOAD_SUFFIX)
  )
}
