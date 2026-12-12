import { dialog, nativeImage, type BrowserWindow, type OpenDialogOptions } from 'electron'
import { readFile } from 'node:fs/promises'
import { PHOTO_PREFIX } from '../group/player-profiles'

const SKIN_WIDTH = 64
const SKIN_HEIGHTS = [32, 64]
const MAX_SKIN_BYTES = 40_000
const NOT_A_SKIN_MESSAGE = 'A skin é um PNG 64x64'

/** The file goes to the other players as it is, so only what the game reads as a skin gets in. */
export async function pickSkin(window: BrowserWindow | undefined): Promise<string | undefined> {
  const options: OpenDialogOptions = { properties: ['openFile'], filters: [{ name: 'Skin', extensions: ['png'] }] }
  const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options)
  if (result.canceled) return undefined
  const content = await readFile(result.filePaths[0])
  const { width, height } = nativeImage.createFromBuffer(content).getSize()
  if (width !== SKIN_WIDTH || !SKIN_HEIGHTS.includes(height) || content.length > MAX_SKIN_BYTES) throw new Error(NOT_A_SKIN_MESSAGE)
  return PHOTO_PREFIX + content.toString('base64')
}
