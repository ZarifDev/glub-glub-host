import type { TransferProgress } from '../../shared/contract'

export interface SyncListener {
  onProgress(progress: TransferProgress): void
  onRateLimitWait(): void
}

export function trackProgress(totalBytes: number, onProgress: (progress: TransferProgress) => void): (bytes: number) => void {
  let doneBytes = 0
  onProgress({ doneBytes, totalBytes })
  return (bytes) => {
    doneBytes += bytes
    onProgress({ doneBytes, totalBytes })
  }
}

export const totalSize = (files: { size: number }[]): number => files.reduce((sum, file) => sum + file.size, 0)
