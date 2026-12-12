import { dialog, nativeImage, type BrowserWindow, type OpenDialogOptions } from 'electron'
import { PHOTO_PREFIX } from '../group/player-profiles'

const PHOTO_SIZE = 64
const UNREADABLE_PHOTO_MESSAGE = 'Imagem não reconhecida'

/** Returns the chosen picture cropped to a small square, so it fits in the group's repository. */
export async function pickPhoto(window: BrowserWindow | undefined): Promise<string | undefined> {
  const options: OpenDialogOptions = { properties: ['openFile'], filters: [{ name: 'Imagem', extensions: ['png', 'jpg', 'jpeg'] }] }
  const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options)
  if (result.canceled) return undefined
  const image = nativeImage.createFromPath(result.filePaths[0])
  if (image.isEmpty()) throw new Error(UNREADABLE_PHOTO_MESSAGE)
  const { width, height } = image.getSize()
  const side = Math.min(width, height)
  const square = image.crop({ x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), width: side, height: side })
  return PHOTO_PREFIX + square.resize({ width: PHOTO_SIZE, height: PHOTO_SIZE }).toPNG().toString('base64')
}
