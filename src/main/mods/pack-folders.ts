import { isSafeRelativePath } from '../storage/safe-path'

export const MODS_FOLDER = 'mods'
/** Everything besides the jars that a modpack changes the game with. */
export const EXTRA_FOLDERS = ['config', 'defaultconfigs', 'kubejs', 'scripts']
/** Only players need these, so the server never gets a copy. */
export const PLAYER_FOLDERS = ['resourcepacks', 'shaderpacks']
/** Touched in the game folder whenever its mods change, so a game opened before that is told apart. */
export const MODS_CHANGED_FILE = 'glub-glub-mods-changed'
/** A list or archive from the group could name any file, such as a jar in the mods folder. */
export const isPackFolderFile = (file: string): boolean =>
  isSafeRelativePath(file) && [...EXTRA_FOLDERS, ...PLAYER_FOLDERS].some((folder) => file.startsWith(`${folder}/`))
