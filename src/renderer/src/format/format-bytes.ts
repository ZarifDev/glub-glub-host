const BYTES_PER_MEGABYTE = 1024 * 1024
const megabyteFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })

export function formatMegabytes(bytes: number): string {
  return megabyteFormat.format(bytes / BYTES_PER_MEGABYTE)
}

export function formatTransferred(doneBytes: number, totalBytes: number): string {
  return `${formatMegabytes(doneBytes)} de ${formatMegabytes(totalBytes)} MB`
}
