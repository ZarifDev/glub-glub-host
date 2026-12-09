const BYTES_PER_KILOBYTE = 1024
const BYTES_PER_MEGABYTE = BYTES_PER_KILOBYTE * 1024
const WHOLE_NUMBER_FROM_MEGABYTES = 10

const oneDecimalFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
const wholeFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })

export function formatSpeed(bytesPerSecond: number): string {
  if (bytesPerSecond < BYTES_PER_MEGABYTE) return `${wholeFormat.format(bytesPerSecond / BYTES_PER_KILOBYTE)} KB/s`
  const megabytes = bytesPerSecond / BYTES_PER_MEGABYTE
  const format = megabytes < WHOLE_NUMBER_FROM_MEGABYTES ? oneDecimalFormat : wholeFormat
  return `${format.format(megabytes)} MB/s`
}
