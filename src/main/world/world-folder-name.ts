import { pickFreeName } from '../storage/pick-free-name'

const INVALID_CHARACTERS = /[<>:"/\\|?*\x00-\x1f]/g
const TRAILING_DOTS_AND_SPACES = /[. ]+$/
const RESERVED_WINDOWS_NAME = /^(con|prn|aux|nul|com\d|lpt\d)$/i
const FALLBACK_NAME = 'mundo'

export function sanitizeFolderName(name: string): string {
  const cleaned = name.replace(INVALID_CHARACTERS, '-').trim().replace(TRAILING_DOTS_AND_SPACES, '')
  if (cleaned === '') return FALLBACK_NAME
  return RESERVED_WINDOWS_NAME.test(cleaned) ? `${cleaned}-${FALLBACK_NAME}` : cleaned
}

export const pickWorldFolderName = (groupName: string, isTaken: (candidate: string) => Promise<boolean>): Promise<string> =>
  pickFreeName(sanitizeFolderName(groupName), isTaken)
