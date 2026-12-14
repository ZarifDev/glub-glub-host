export const MODS_FOLDER = 'mods'
/** Everything besides the jars that a modpack changes the game with. */
export const EXTRA_FOLDERS = ['config', 'defaultconfigs', 'kubejs', 'scripts']
/** Only players need these, so the server never gets a copy. */
export const PLAYER_FOLDERS = ['resourcepacks', 'shaderpacks']
/** Touched in the game folder whenever its mods change, so a game opened before that is told apart. */
export const MODS_CHANGED_FILE = 'glub-glub-mods-changed'
