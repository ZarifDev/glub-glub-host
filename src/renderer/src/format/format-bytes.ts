import type { TransferProgress } from '../../../shared/contract'

const BYTES_PER_MEGABYTE = 1024 * 1024
const megabyteFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })

export function formatMegabytes(bytes: number): string {
  return megabyteFormat.format(bytes / BYTES_PER_MEGABYTE)
}

export function formatTransferred(doneBytes: number, totalBytes: number): string {
  return `${formatMegabytes(doneBytes)} de ${formatMegabytes(totalBytes)} MB`
}

export function describeTransferProgress(progress?: TransferProgress) {
  if (!progress || progress.totalBytes <= 0) return undefined
  const { doneBytes, totalBytes } = progress
  return {
    fraction: Math.min(1, Math.max(0, doneBytes / totalBytes)),
    text: formatTransferred(doneBytes, totalBytes)
  }
}
