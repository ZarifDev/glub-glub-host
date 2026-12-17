import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Size } from 'electron'
import { PARTIAL_FILE_SUFFIX, readJsonIfExists } from '../storage/stored-file'

const DEFAULT_WINDOW_SIZE = { width: 920, height: 720 }
export const MINIMUM_WINDOW_SIZE = { width: 800, height: 600 }

export interface WindowPlacement extends Size {
  isMaximized: boolean
}

export function resolveWindowPlacement(saved: unknown, available: Size): WindowPlacement {
  const placement = saved && typeof saved === 'object' ? saved : {}
  const readDimension = (axis: keyof Size) => {
    const value = axis in placement ? (placement as Partial<Size>)[axis] : undefined
    const dimension = typeof value === 'number' && Number.isSafeInteger(value) && value > 0
      ? value
      : DEFAULT_WINDOW_SIZE[axis]
    const minimum = MINIMUM_WINDOW_SIZE[axis]
    return Math.min(Math.max(available[axis], minimum), Math.max(minimum, dimension))
  }
  return {
    width: readDimension('width'),
    height: readDimension('height'),
    isMaximized: 'isMaximized' in placement && placement.isMaximized === true
  }
}

export async function loadWindowPlacement(path: string, available: Size): Promise<WindowPlacement> {
  const stored = await readJsonIfExists<unknown>(path).catch((error: unknown) => {
    console.warn('Tamanho da janela não lido', error)
    return undefined
  })
  return resolveWindowPlacement(stored, available)
}

export function saveWindowPlacement(path: string, placement: WindowPlacement): void {
  const partialPath = path + PARTIAL_FILE_SUFFIX
  try {
    // Closing can end the process immediately after this listener.
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(partialPath, JSON.stringify(placement), { flush: true })
    renameSync(partialPath, path)
  } catch (error) {
    console.warn('Tamanho da janela não salvo', error)
  }
}
